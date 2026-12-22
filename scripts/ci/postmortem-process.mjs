#!/usr/bin/env node

// ============================================================================
// postmortem-process.mjs — Proceso de postmortem blameless (Stage 11,
// change `cd-stage11-postmortem-process`).
// ADVISORY: artefacto de proceso y gobierno; NO es gate de merge ni miembro
// del agregador stage11-monitoring.
// ============================================================================
// Subcomandos:
//   verify [--config config/postmortem-process.json] [--now ISO] [--out]
//     Valida la configuracion (5 triggers SRE con umbrales por servicio,
//     plantilla, cualquiera-puede-pedir, review gate, acciones, sin PII), la
//     plantilla real, el incidente de ejemplo, la documentacion y la marca
//     `(exists)` en la seccion 23.3 del pipeline.
//   validate --incident <json> [--config ...] [--now ISO] [--out]
//     Valida un postmortem contra el proceso: campos, triggers/servicios,
//     secciones de plantilla, 5 porques, acciones con owner/fecha/criterio
//     medible, review gate con plazo y ausencia de PII.
//
// Exit: 0 PASS/OK; 1 FAIL; 2 uso/lectura/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';

export const REPORT_KIND = 'stage11-postmortem-process';
export const VALIDATION_KIND = 'stage11-postmortem-process-validation';
export const DEFAULT_CONFIG_PATH = 'config/postmortem-process.json';
export const DEFAULT_OUT_PATH =
  'stage11-reports/postmortem-process-validation.json';
export const DEFAULT_VERIFY_OUT_PATH =
  'stage11-reports/postmortem-process-verify.json';
export const SERVICES = ['api', 'web', 'database'];
export const REQUIRED_TRIGGERS = [
  'downtime-degradation',
  'data-loss',
  'on-call-intervention',
  'resolution-time',
  'monitoring-failure',
];
export const REQUIRED_SECTIONS = [
  'impact',
  'timeline',
  'cause',
  'fiveWhys',
  'delays',
];
export const REQUIRED_ACTION_FIELDS = [
  'owner',
  'dueDate',
  'measurableCriteria',
];
export const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
export const PERSONAL_DATA_KEYS = [
  'email',
  'phone',
  'phoneNumber',
  'address',
  'userName',
  'fullName',
  'userId',
];

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      args[token.slice(2)] = value;
      i += 1;
    } else {
      args[token.slice(2)] = true;
    }
  }
  return args;
}

function parseDate(value) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function readText(root, relativePath) {
  try {
    return fs.readFileSync(path.resolve(root, relativePath), 'utf8');
  } catch {
    return null;
  }
}

function readJson(filePath, label) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read ${label} ${filePath}: ${error.message}`);
  }
}

function writeJson(outPath, report) {
  if (!outPath) return;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
}

function sameStringArray(left, right) {
  if (!Array.isArray(left) || left.length !== right.length) return false;
  return left.every((value, index) => value === right[index]);
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function validateConfig(config) {
  const errors = [];
  if (!isPlainObject(config)) {
    return ['config must be an object'];
  }
  if (config.change !== 'cd-stage11-postmortem-process') {
    errors.push('change must be cd-stage11-postmortem-process');
  }
  if (config.verdict !== 'ADVISORY') {
    errors.push('verdict must be ADVISORY (no merge gate)');
  }
  if (!sameStringArray(config.services, SERVICES)) {
    errors.push(`services must be ${SERVICES.join(', ')}`);
  }

  if (!Array.isArray(config.triggers) || config.triggers.length !== 5) {
    errors.push('triggers must define the 5 SRE triggers');
  } else {
    const ids = config.triggers.map((trigger) => trigger?.id);
    if (!sameStringArray(ids, REQUIRED_TRIGGERS)) {
      errors.push(
        `trigger ids must be ${REQUIRED_TRIGGERS.join(', ')} (in order)`
      );
    }
    for (const trigger of config.triggers) {
      if (!nonEmptyString(trigger?.name)) {
        errors.push(`trigger ${trigger?.id ?? '?'} must have a name`);
      }
      if (!isPlainObject(trigger?.thresholds)) {
        errors.push(`trigger ${trigger?.id ?? '?'} must define thresholds`);
        continue;
      }
      for (const service of SERVICES) {
        const thresholds = trigger.thresholds[service];
        if (
          !isPlainObject(thresholds) ||
          Object.keys(thresholds).length === 0
        ) {
          errors.push(
            `trigger ${trigger?.id ?? '?'} must define thresholds for ${service}`
          );
          continue;
        }
        for (const [key, value] of Object.entries(thresholds)) {
          if (!Number.isFinite(value) || value < 0) {
            errors.push(
              `threshold ${trigger?.id ?? '?'}.${service}.${key} must be a non-negative number`
            );
          }
        }
      }
    }
  }

  const template = config.template ?? {};
  if (!nonEmptyString(template.path)) {
    errors.push('template.path is required');
  }
  if (!sameStringArray(template.requiredSections, REQUIRED_SECTIONS)) {
    errors.push(
      `template.requiredSections must be ${REQUIRED_SECTIONS.join(', ')}`
    );
  }
  if (!isPlainObject(template.sectionHeadings)) {
    errors.push('template.sectionHeadings is required');
  } else {
    for (const section of REQUIRED_SECTIONS) {
      if (!nonEmptyString(template.sectionHeadings[section])) {
        errors.push(`template.sectionHeadings.${section} is required`);
      }
    }
  }

  const request = config.anyoneCanRequest ?? {};
  if (request.allowed !== true) {
    errors.push('anyoneCanRequest.allowed must be true');
  }
  if (request.justificationRequired !== false) {
    errors.push('anyoneCanRequest.justificationRequired must be false');
  }
  if (!nonEmptyString(request.note)) {
    errors.push('anyoneCanRequest.note is required');
  }

  const review = config.reviewGate ?? {};
  if (!nonEmptyString(review.owner)) {
    errors.push('reviewGate.owner is required');
  }
  if (review.requiredBeforeClose !== true) {
    errors.push('reviewGate.requiredBeforeClose must be true');
  }
  if (!Number.isFinite(review.timelineDays) || review.timelineDays <= 0) {
    errors.push('reviewGate.timelineDays must be a positive number');
  }
  if (
    !Number.isFinite(review.closeTimelineDays) ||
    review.closeTimelineDays <= 0
  ) {
    errors.push('reviewGate.closeTimelineDays must be a positive number');
  }
  if (
    Number.isFinite(review.timelineDays) &&
    Number.isFinite(review.closeTimelineDays) &&
    review.timelineDays > review.closeTimelineDays
  ) {
    errors.push('reviewGate.timelineDays cannot exceed closeTimelineDays');
  }
  if (!nonEmptyString(review.note)) {
    errors.push('reviewGate.note is required');
  }

  const actions = config.actionItems ?? {};
  if (!sameStringArray(actions.requiredFields, REQUIRED_ACTION_FIELDS)) {
    errors.push(
      `actionItems.requiredFields must be ${REQUIRED_ACTION_FIELDS.join(', ')}`
    );
  }
  if (!Number.isFinite(actions.dueDateMaxDays) || actions.dueDateMaxDays <= 0) {
    errors.push('actionItems.dueDateMaxDays must be a positive number');
  }

  const noPII = config.noPII ?? {};
  if (noPII.required !== true) {
    errors.push('noPII.required must be true');
  }
  if (!nonEmptyString(noPII.note)) {
    errors.push('noPII.note is required');
  }

  const sample = config.sampleIncident ?? {};
  if (!nonEmptyString(sample.json)) {
    errors.push('sampleIncident.json is required');
  }
  if (!nonEmptyString(sample.markdown)) {
    errors.push('sampleIncident.markdown is required');
  }
  if (!nonEmptyString(config.documentation?.doc)) {
    errors.push('documentation.doc is required');
  }
  if (!nonEmptyString(config.documentation?.traceability)) {
    errors.push('documentation.traceability is required');
  }
  if (!nonEmptyString(config.verification?.script)) {
    errors.push('verification.script is required');
  }
  if (config.verification?.deployGate !== false) {
    errors.push('verification.deployGate must be false (ADVISORY)');
  }
  return errors;
}

function collectStrings(value, keyPath, output) {
  if (typeof value === 'string') {
    output.push({ path: keyPath, value });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) =>
      collectStrings(entry, `${keyPath}[${index}]`, output)
    );
    return;
  }
  if (isPlainObject(value)) {
    for (const [key, entry] of Object.entries(value)) {
      const nextPath = keyPath ? `${keyPath}.${key}` : key;
      if (PERSONAL_DATA_KEYS.includes(key)) {
        output.push({ path: nextPath, value: `__forbidden_key__${key}` });
      }
      collectStrings(entry, nextPath, output);
    }
  }
}

function findPII(postmortem) {
  const errors = [];
  if (
    !Array.isArray(postmortem.personalData) ||
    postmortem.personalData.length > 0
  ) {
    errors.push('postmortem must not include personalData (PII)');
  }
  const strings = [];
  collectStrings(postmortem, '', strings);
  for (const entry of strings) {
    if (entry.value.startsWith('__forbidden_key__')) {
      errors.push(`PII field is not allowed: ${entry.path}`);
      continue;
    }
    if (EMAIL_RE.test(entry.value)) {
      errors.push(`PII email pattern found in ${entry.path || 'record'}`);
    }
  }
  return errors;
}

export function validatePostmortem({
  postmortem,
  config,
  now = new Date(),
} = {}) {
  const errors = [];
  const checks = {};
  const configErrors = validateConfig(config);
  if (configErrors.length > 0) {
    return {
      kind: VALIDATION_KIND,
      verdict: 'FAIL',
      advisory: 'ADVISORY',
      checks: {},
      errors: configErrors,
    };
  }
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return {
      kind: VALIDATION_KIND,
      verdict: 'FAIL',
      advisory: 'ADVISORY',
      checks: {},
      errors: ['now must be a valid date'],
    };
  }
  if (!isPlainObject(postmortem)) {
    return {
      kind: VALIDATION_KIND,
      verdict: 'FAIL',
      advisory: 'ADVISORY',
      checks: {},
      errors: ['postmortem must be an object'],
    };
  }

  const fieldErrors = [];
  for (const field of [
    'postmortemId',
    'incidentId',
    'title',
    'severity',
    'requestedBy',
  ]) {
    if (!nonEmptyString(postmortem[field])) {
      fieldErrors.push(`postmortem must have a ${field}`);
    }
  }
  if (!Array.isArray(postmortem.services) || postmortem.services.length === 0) {
    fieldErrors.push('postmortem must list affected services');
  } else {
    for (const service of postmortem.services) {
      if (!SERVICES.includes(service)) {
        fieldErrors.push(`unknown service: ${service}`);
      }
    }
  }
  if (!Array.isArray(postmortem.triggers) || postmortem.triggers.length === 0) {
    fieldErrors.push('postmortem must list triggered triggers');
  } else {
    for (const trigger of postmortem.triggers) {
      if (!REQUIRED_TRIGGERS.includes(trigger)) {
        fieldErrors.push(`unknown trigger: ${trigger}`);
      }
    }
  }
  const openedAt = parseDate(postmortem.openedAt);
  if (!openedAt) {
    fieldErrors.push('postmortem must have a valid openedAt');
  } else if (openedAt.getTime() > nowDate.getTime()) {
    fieldErrors.push('postmortem openedAt cannot be in the future');
  }
  const reviewOwner = config.reviewGate.owner;
  if (postmortem.severity && !/^SEV[1-4]$/.test(postmortem.severity)) {
    fieldErrors.push('postmortem severity must be SEV1-SEV4');
  }
  const sampleRequest = postmortem.requestedBy;
  if (!nonEmptyString(sampleRequest)) {
    fieldErrors.push('postmortem must record requestedBy (anyone can request)');
  }
  errors.push(...fieldErrors);
  checks.fields = fieldErrors.length === 0;

  const sectionErrors = [];
  if (!nonEmptyString(postmortem.impact)) {
    sectionErrors.push('impact section is required');
  }
  if (!Array.isArray(postmortem.timeline) || postmortem.timeline.length === 0) {
    sectionErrors.push('timeline section is required');
  } else {
    let previous = null;
    for (const [index, event] of postmortem.timeline.entries()) {
      const at = parseDate(event?.at);
      if (!at) {
        sectionErrors.push(`timeline[${index}] must have a valid at`);
        continue;
      }
      if (!nonEmptyString(event?.event)) {
        sectionErrors.push(`timeline[${index}] must have an event`);
      }
      if (at.getTime() > nowDate.getTime()) {
        sectionErrors.push(`timeline[${index}] cannot be in the future`);
      }
      if (previous && at.getTime() < previous.getTime()) {
        sectionErrors.push('timeline must be in chronological order');
      }
      previous = at;
    }
  }
  if (!nonEmptyString(postmortem.cause)) {
    sectionErrors.push('cause section is required');
  }
  if (
    !Array.isArray(postmortem.fiveWhys) ||
    postmortem.fiveWhys.length !== 5 ||
    postmortem.fiveWhys.some((why) => !nonEmptyString(why))
  ) {
    sectionErrors.push('fiveWhys must contain 5 non-empty questions');
  }
  if (
    !isPlainObject(postmortem.delays) ||
    !nonEmptyString(postmortem.delays.detection) ||
    !nonEmptyString(postmortem.delays.recovery)
  ) {
    sectionErrors.push(
      'delays section must explain what delayed detection and recovery'
    );
  }
  errors.push(...sectionErrors);
  checks.template = sectionErrors.length === 0;

  const actionErrors = [];
  if (
    !Array.isArray(postmortem.actionItems) ||
    postmortem.actionItems.length === 0
  ) {
    actionErrors.push('at least one action item is required');
  } else {
    const closedAt = parseDate(postmortem.review?.closedAt);
    for (const [index, item] of postmortem.actionItems.entries()) {
      if (!nonEmptyString(item?.id)) {
        actionErrors.push(`actionItems[${index}] must have an id`);
      }
      for (const field of REQUIRED_ACTION_FIELDS) {
        if (!nonEmptyString(item?.[field])) {
          actionErrors.push(`actionItems[${index}] must have ${field}`);
        }
      }
      const dueDate = parseDate(item?.dueDate);
      if (item?.dueDate && !dueDate) {
        actionErrors.push(`actionItems[${index}].dueDate must be a valid date`);
      } else if (dueDate && openedAt) {
        if (dueDate.getTime() < openedAt.getTime()) {
          actionErrors.push(
            `actionItems[${index}].dueDate cannot be before openedAt`
          );
        }
        const maxDue = config.actionItems.dueDateMaxDays;
        const closedBase = closedAt ?? openedAt;
        const limit = new Date(
          closedBase.getTime() + maxDue * 24 * 60 * 60 * 1000
        );
        if (dueDate.getTime() > limit.getTime()) {
          actionErrors.push(
            `actionItems[${index}].dueDate must be within ${maxDue} days`
          );
        }
      }
    }
  }
  errors.push(...actionErrors);
  checks.actionItems = actionErrors.length === 0;

  const reviewErrors = [];
  const review = postmortem.review;
  if (!isPlainObject(review)) {
    reviewErrors.push('review section is required');
  } else {
    if (review.required !== true) {
      reviewErrors.push('review.required must be true before closing');
    }
    if (!nonEmptyString(review.reviewer)) {
      reviewErrors.push('review.reviewer is required');
    } else if (config.reviewGate.owner && review.reviewer !== reviewOwner) {
      reviewErrors.push(
        `review.reviewer must be the review gate owner (${reviewOwner})`
      );
    }
    const reviewedAt = parseDate(review.reviewedAt);
    const closedAt = parseDate(review.closedAt);
    if (!reviewedAt) {
      reviewErrors.push('review.reviewedAt must be a valid date');
    }
    if (!closedAt) {
      reviewErrors.push('review.closedAt must be a valid date');
    }
    if (openedAt && reviewedAt) {
      if (reviewedAt.getTime() > nowDate.getTime()) {
        reviewErrors.push('review.reviewedAt cannot be in the future');
      }
      const reviewLimit = new Date(
        openedAt.getTime() +
          config.reviewGate.timelineDays * 24 * 60 * 60 * 1000
      );
      if (reviewedAt.getTime() > reviewLimit.getTime()) {
        reviewErrors.push(
          `review must occur within ${config.reviewGate.timelineDays} days of openedAt`
        );
      }
    }
    if (openedAt && closedAt) {
      if (closedAt.getTime() > nowDate.getTime()) {
        reviewErrors.push('review.closedAt cannot be in the future');
      }
      const closeLimit = new Date(
        openedAt.getTime() +
          config.reviewGate.closeTimelineDays * 24 * 60 * 60 * 1000
      );
      if (closedAt.getTime() > closeLimit.getTime()) {
        reviewErrors.push(
          `postmortem must close within ${config.reviewGate.closeTimelineDays} days of openedAt`
        );
      }
    }
    if (reviewedAt && closedAt && closedAt.getTime() < reviewedAt.getTime()) {
      reviewErrors.push('postmortem cannot close before review');
    }
  }
  errors.push(...reviewErrors);
  checks.reviewGate = reviewErrors.length === 0;

  const piiErrors = findPII(postmortem);
  errors.push(...piiErrors);
  checks.noPII = piiErrors.length === 0;

  return {
    kind: VALIDATION_KIND,
    generatedAt: nowDate.toISOString(),
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    advisory: 'ADVISORY',
    postmortemId: postmortem.postmortemId ?? null,
    incidentId: postmortem.incidentId ?? null,
    checks,
    errors: [...new Set(errors)],
  };
}

export function verifyPostmortemProcess({
  config,
  root = process.cwd(),
  now = new Date(),
} = {}) {
  const errors = [];
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return {
      kind: REPORT_KIND,
      verdict: 'FAIL',
      checks: {},
      errors: ['now must be a valid date'],
    };
  }
  const configErrors = validateConfig(config);
  const configOk = configErrors.length === 0;

  const templateText = configOk ? readText(root, config.template.path) : null;
  const headingsOk =
    configOk &&
    typeof templateText === 'string' &&
    REQUIRED_SECTIONS.every((section) =>
      templateText.includes(config.template.sectionHeadings[section])
    );
  const templateRulesOk =
    typeof templateText === 'string' &&
    /blameless/i.test(templateText) &&
    /cualquiera|anyone/i.test(templateText) &&
    /PII/i.test(templateText) &&
    /review/i.test(templateText) &&
    /5 porqu|5-whys|five why/i.test(templateText);

  let sample = null;
  if (configOk) {
    try {
      sample = readJson(
        path.resolve(root, config.sampleIncident.json),
        'sample incident'
      );
    } catch (error) {
      errors.push(error.message);
    }
  }
  const sampleValidation = sample
    ? validatePostmortem({ postmortem: sample, config, now: nowDate })
    : { verdict: 'FAIL', checks: {}, errors: [] };
  const sampleMarkdown = configOk
    ? readText(root, config.sampleIncident.markdown)
    : null;
  const sampleMarkdownOk =
    configOk &&
    typeof sampleMarkdown === 'string' &&
    REQUIRED_SECTIONS.every((section) =>
      sampleMarkdown.includes(config.template.sectionHeadings[section])
    );
  const sampleOk =
    sampleValidation.verdict === 'PASS' &&
    sampleMarkdownOk &&
    sampleValidation.checks?.reviewGate === true;

  const docText = configOk ? readText(root, config.documentation.doc) : null;
  const docOk =
    typeof docText === 'string' &&
    /ADVISORY/.test(docText) &&
    /trigger/i.test(docText) &&
    /cualquiera|anyone/i.test(docText) &&
    /review/i.test(docText) &&
    /owner/i.test(docText) &&
    /PII/i.test(docText) &&
    /5 porqu|5-whys/i.test(docText);
  const traceabilityText = configOk
    ? readText(root, config.documentation.traceability)
    : null;
  const traceabilityOk =
    typeof traceabilityText === 'string' &&
    traceabilityText.includes('cd-stage11-postmortem-process') &&
    /postmortem-process\.json/.test(traceabilityText);

  const deployText = readText(root, '.github/workflows/deploy.yml');
  const noDeployGateOk =
    typeof deployText === 'string' &&
    !deployText.includes('postmortem-process');

  const pipelineText = readText(
    root,
    'docs/ci-cd/ci-cd-pipeline-empresarial.md'
  );
  const pipelineBoxOk =
    typeof pipelineText === 'string' &&
    pipelineText.includes('cd-stage11-postmortem-process [ADVISORY] (exists)');

  const checks = {
    config: configOk,
    template: Boolean(headingsOk && templateRulesOk),
    anyoneCanRequest: configOk && config.anyoneCanRequest.allowed === true,
    reviewGate: configOk && config.reviewGate.requiredBeforeClose === true,
    actionItems:
      configOk &&
      sameStringArray(
        config.actionItems.requiredFields,
        REQUIRED_ACTION_FIELDS
      ),
    noPII: configOk && config.noPII.required === true,
    sampleIncident: sampleOk,
    docs: docOk,
    traceability: traceabilityOk,
    noDeployGate: noDeployGateOk,
    pipelineBox: pipelineBoxOk,
  };
  for (const [name, ok] of Object.entries(checks)) {
    if (!ok) errors.push(`check failed: ${name}`);
  }
  if (!configOk) errors.push(...configErrors);
  if (sample && sampleValidation.verdict !== 'PASS') {
    errors.push(...sampleValidation.errors);
  }
  return {
    kind: REPORT_KIND,
    generatedAt: nowDate.toISOString(),
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    advisory: 'ADVISORY',
    checks,
    sampleChecks: sampleValidation.checks ?? {},
    errors: [...new Set(errors)],
  };
}

function main(argv) {
  const [subcommand, ...rest] = argv;
  const args = parseArgs(rest);
  const configPath = args.config || DEFAULT_CONFIG_PATH;
  const nowDate = args.now ? parseDate(args.now) : new Date();
  if (args.now && !nowDate) {
    console.error(`Invalid --now value: ${args.now}`);
    return 2;
  }
  let config;
  try {
    config = readJson(configPath, 'config');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  if (subcommand === 'verify') {
    const report = verifyPostmortemProcess({
      config,
      root: process.cwd(),
      now: nowDate,
    });
    try {
      writeJson(args.out || DEFAULT_VERIFY_OUT_PATH, report);
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    console.log(
      `Postmortem process setup ${report.verdict} (${report.errors.length} error(s))`
    );
    return report.verdict === 'PASS' ? 0 : 1;
  }
  if (subcommand === 'validate') {
    if (!args.incident || args.incident === true) {
      console.error('Usage: postmortem-process.mjs validate --incident <json>');
      return 2;
    }
    let postmortem;
    try {
      postmortem = readJson(args.incident, 'incident');
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    const report = validatePostmortem({
      postmortem,
      config,
      now: nowDate,
    });
    try {
      writeJson(args.out || DEFAULT_OUT_PATH, report);
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    console.log(
      `Postmortem validation ${report.verdict} (${report.errors.length} error(s))`
    );
    return report.verdict === 'PASS' ? 0 : 1;
  }
  console.error('Usage: postmortem-process.mjs <validate|verify> [options]');
  return 2;
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  const urlPath = new URL(import.meta.url).pathname.replace(
    /^\/([A-Za-z]:)/,
    '$1'
  );
  return path.resolve(process.argv[1]) === path.resolve(urlPath);
})();

if (isDirectRun) {
  process.exitCode = main(process.argv.slice(2));
}
