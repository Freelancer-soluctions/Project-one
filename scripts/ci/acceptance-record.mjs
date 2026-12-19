#!/usr/bin/env node

// ============================================================================
// acceptance-record.mjs — Acceptance record de Stage 7 (change
// `ci-stage7-acceptance-record`).
// ============================================================================
// Produce/verifica el registro de aceptación consumido por Stage 9 (sin
// repetir UAT). Fail-closed:
//   - cada requisito del manifiesto UAT (`e2e/uat/uat-requirements.json`) debe
//     tener al menos un test JUnit etiquetado `@RN-xxx` y todos esos tests
//     deben pasar (sin failure/error/skipped);
//   - el checklist manual firmado (`docs/quality/uat-signoff.json`) debe tener
//     approvedBy, approvedAt ISO válido y todos los ítems checked=true.
//
// Uso:
//   node scripts/ci/acceptance-record.mjs --requirements <json> --junit <xml> \
//     --signoff <json> --out <json>
//   node scripts/ci/acceptance-record.mjs --verify <acceptance-record.json>
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REQUIREMENT_TAG_RE = /@(RN-[A-Z0-9-]+)/g;

const decodeXml = (value) =>
  value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

/**
 * Parsea testcases de un JUnit XML (sin dependencias externas).
 *
 * @param {string} xml
 * @returns {Array<{name: string, classname: string, failed: boolean, skipped: boolean, tags: string[]}>}
 */
export function parseJunit(xml) {
  if (typeof xml !== 'string') return [];
  const cases = [];
  const re = /<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g;
  let match;
  while ((match = re.exec(xml))) {
    const attrs = match[1] || '';
    const body = match[3] || '';
    const rawName = (attrs.match(/\bname="([^"]*)"/) || [])[1] || '';
    const rawClass = (attrs.match(/\bclassname="([^"]*)"/) || [])[1] || '';
    const name = decodeXml(rawName);
    const classname = decodeXml(rawClass);
    const tags = [...`${name} ${classname}`.matchAll(REQUIREMENT_TAG_RE)].map(
      (m) => m[1]
    );
    cases.push({
      name,
      classname,
      failed: /<failure\b|<error\b/.test(body),
      skipped: /<skipped\b/.test(body),
      tags: [...new Set(tags)],
    });
  }
  return cases;
}

/**
 * Evalúa el registro a partir de requisitos, JUnit y sign-off manual.
 *
 * @param {object} input
 * @param {Array<{id: string, description?: string}>|{requirements: Array<{id: string, description?: string}>}} input.requirements
 * @param {string} input.junitXml
 * @param {object|null|undefined} input.signoff
 * @param {string} [input.generatedAt]
 * @returns {{complete: boolean, missing: string[], record: object}}
 */
function addDays(dateStr, days) {
  const base = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(base.getTime())) return '';
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

const sameActor = (a, b) => {
  const left = String(a ?? '').trim();
  const right = String(b ?? '').trim();
  return (
    left !== '' && right !== '' && left.toLowerCase() === right.toLowerCase()
  );
};

/**
 * Evalúa el registro a partir de requisitos, JUnit y sign-off manual.
 *
 * @param {object} input
 * @param {Array<{id: string, description?: string}>|{requirements: Array<{id: string, description?: string}>}} input.requirements
 * @param {string} input.junitXml
 * @param {object|null|undefined} input.signoff
 * @param {string} [input.generatedAt]
 * @param {string} [input.actor] actor del run que aprueba (`github.actor`)
 * @param {string} [input.author] autor del cambio
 * @param {string} [input.runId]
 * @param {boolean} [input.sodRequired] AC-5 exigido por cliente/auditor
 * @returns {{complete: boolean, missing: string[], record: object}}
 */
export function evaluateAcceptanceRecord({
  requirements,
  junitXml,
  signoff,
  generatedAt = new Date().toISOString(),
  actor = '',
  author = '',
  runId = '',
  sodRequired = false,
}) {
  const list = Array.isArray(requirements)
    ? requirements
    : Array.isArray(requirements?.requirements)
      ? requirements.requirements
      : [];
  const cases = parseJunit(junitXml);
  const missing = [];
  const automatedRequirements = [];

  if (list.length === 0) {
    missing.push('manifiesto de requisitos UAT vacío');
  }

  for (const requirement of list) {
    const id = requirement?.id;
    if (!id) {
      missing.push('requisito sin id');
      continue;
    }
    const matching = cases.filter((testCase) => testCase.tags.includes(id));
    const passed = matching.filter(
      (testCase) => !testCase.failed && !testCase.skipped
    );
    const covered = matching.length > 0;
    const passedOk =
      covered && passed.length > 0 && passed.length === matching.length;
    const entry = {
      id,
      description: requirement.description || '',
      covered,
      passed: passedOk,
      tests: matching.map((testCase) => testCase.name),
    };
    automatedRequirements.push(entry);
    if (!covered) missing.push(`requisito ${id} sin test automatizado`);
    if (covered && !passedOk)
      missing.push(`requisito ${id} con test fallido/skipped`);
  }

  const checklist = Array.isArray(signoff?.checklist) ? signoff.checklist : [];
  const manualErrors = [];
  if (!signoff || typeof signoff !== 'object') {
    manualErrors.push('falta sign-off manual');
  } else {
    if (!String(signoff.approvedBy || '').trim()) {
      manualErrors.push('falta approvedBy en el sign-off manual');
    }
    const approvedAt = String(signoff.approvedAt || '').trim();
    if (!approvedAt || Number.isNaN(Date.parse(approvedAt))) {
      manualErrors.push('approvedAt inválido o ausente en el sign-off manual');
    }
    if (checklist.length === 0) {
      manualErrors.push('checklist manual vacío');
    }
    const unchecked = checklist.filter((item) => item?.checked !== true);
    if (unchecked.length > 0) {
      manualErrors.push(
        `ítems del checklist sin marcar: ${unchecked
          .map((item) => item?.id || '(sin id)')
          .join(', ')}`
      );
    }
  }
  missing.push(...manualErrors);

  const approvedBy = String(signoff?.approvedBy || '').trim();
  const approvedAt = String(signoff?.approvedAt || '').trim();
  const approver = String(signoff?.approverName || approvedBy).trim();
  const approverActor = String(actor ?? '').trim();
  const changeAuthor = String(author ?? '').trim();
  const approverIsAuthor =
    sameActor(approver, changeAuthor) || sameActor(approverActor, changeAuthor);
  const baseDate =
    approvedAt && !Number.isNaN(Date.parse(approvedAt))
      ? approvedAt.slice(0, 10)
      : generatedAt.slice(0, 10);
  let sodException = null;
  if (approverIsAuthor) {
    sodException = {
      id: `sod-${String(runId || 'local').trim() || 'local'}`,
      type: 'sod-exception',
      description:
        'Approver equals the author of the change (separation of functions)',
      owner: approver || approverActor || changeAuthor,
      deadline: addDays(baseDate, 90),
      reason:
        'Approver equals change author (AC-5 separation-of-functions exception; only mandatory if a client/auditor requires AC-5 or equivalent)',
      created: baseDate,
      approver,
      approver_actor: approverActor,
      timestamp: approvedAt,
      mandatory: Boolean(sodRequired),
    };
  }

  const record = {
    version: 1,
    kind: 'stage7-acceptance-record',
    generatedAt,
    complete: missing.length === 0,
    automated: {
      total: cases.length,
      requirements: automatedRequirements,
    },
    manual: {
      approvedBy,
      approvedAt,
      checklist,
      approver,
      approver_actor: approverActor,
      timestamp: approvedAt,
    },
    author: changeAuthor,
    sodException,
    missing,
  };

  return { complete: record.complete, missing, record };
}

/**
 * Verifica que un acceptance-record.json es completo (consumo Stage 9).
 *
 * @param {object} record
 * @returns {string[]} errores (vacío = completo)
 */
export function verifyAcceptanceRecord(record) {
  const errors = [];
  if (!record || typeof record !== 'object') {
    return ['registro ausente o inválido'];
  }
  if (record.complete !== true) errors.push('record.complete no es true');
  if (!Array.isArray(record.missing) || record.missing.length > 0) {
    errors.push('record.missing no está vacío');
  }
  const requirements = record.automated?.requirements;
  if (!Array.isArray(requirements) || requirements.length === 0) {
    errors.push('sin requisitos automatizados');
  } else {
    for (const requirement of requirements) {
      if (!requirement?.covered || !requirement?.passed) {
        errors.push(
          `requisito ${requirement?.id ?? '(sin id)'} no cubierto/passed`
        );
      }
    }
  }
  const manual = record.manual;
  if (!String(manual?.approvedBy || '').trim()) errors.push('falta approvedBy');
  if (
    !String(manual?.approvedAt || '').trim() ||
    Number.isNaN(Date.parse(manual.approvedAt))
  ) {
    errors.push('approvedAt inválido');
  }
  const checklist = Array.isArray(manual?.checklist) ? manual.checklist : [];
  if (checklist.length === 0) errors.push('checklist vacío');
  if (checklist.some((item) => item?.checked !== true)) {
    errors.push('checklist con ítems sin marcar');
  }
  const approver = String(manual?.approver || manual?.approvedBy || '').trim();
  const approverActor = String(manual?.approver_actor || '').trim();
  const author = String(record.author || '').trim();
  if (
    (sameActor(approver, author) || sameActor(approverActor, author)) &&
    !record.sodException
  ) {
    errors.push('aprobador coincide con el autor sin excepción SoD');
  }
  if (record.sodException) {
    const sod = record.sodException;
    for (const field of ['owner', 'deadline', 'reason']) {
      if (!String(sod[field] || '').trim()) {
        errors.push(`excepción SoD sin campo obligatorio ${field}`);
      }
    }
    if (sod.deadline && !/^\d{4}-\d{2}-\d{2}$/.test(String(sod.deadline))) {
      errors.push('excepción SoD con deadline inválido');
    }
  }
  return errors;
}

/**
 * Argumentos CLI simples `--flag valor`.
 *
 * @param {string[]} argv
 * @returns {Record<string, string>}
 */
export function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      args[key] = value;
      i += 1;
    } else {
      args[key] = 'true';
    }
  }
  return args;
}

function readJsonSafe(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function runCli(argv) {
  const args = parseArgs(argv);

  if (args.verify) {
    const record = readJsonSafe(args.verify, null);
    const errors = verifyAcceptanceRecord(record);
    if (errors.length > 0) {
      console.error('❌ Acceptance record incompleto (fail-closed):');
      for (const error of errors) console.error(`   ${error}`);
      return 1;
    }
    if (record.sodException) {
      console.log(
        `ℹ️ SoD exception registrada: owner=${record.sodException.owner} deadline=${record.sodException.deadline}`
      );
    }
    console.log('✅ Acceptance record completo y verificado');
    return 0;
  }

  const requirementsPath = args.requirements || 'e2e/uat/uat-requirements.json';
  const junitPath = args.junit || 'e2e/reports/junit-e2e-regression.xml';
  const signoffPath = args.signoff || 'docs/quality/uat-signoff.json';
  const outPath = args.out || 'acceptance-record.json';

  const requirements = readJsonSafe(requirementsPath, []);
  const junitXml = fs.existsSync(junitPath)
    ? fs.readFileSync(junitPath, 'utf8')
    : '';
  const signoff = readJsonSafe(signoffPath, null);

  const result = evaluateAcceptanceRecord({
    requirements,
    junitXml,
    signoff,
    actor: args.actor || process.env.GITHUB_ACTOR || '',
    author: args.author || process.env.CHANGE_AUTHOR || '',
    runId: args['run-id'] || process.env.GITHUB_RUN_ID || '',
    sodRequired:
      args['sod-required'] === 'true' ||
      process.env.SOD_AC5_REQUIRED === 'true',
  });

  fs.writeFileSync(outPath, `${JSON.stringify(result.record, null, 2)}\n`);

  if (!result.complete) {
    console.error(
      `❌ Acceptance record incompleto (fail-closed): ${result.missing.join('; ')}`
    );
    return 1;
  }
  console.log(`✅ Acceptance record completo: ${outPath}`);
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
