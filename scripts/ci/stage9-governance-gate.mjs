#!/usr/bin/env node

// ============================================================================
// stage9-governance-gate.mjs — gate de gobernanza pre-producción de Stage 9
// (change `cd-stage9-governance-gate`).
// ============================================================================
// Orden fail-closed A → B → C (design D1):
//   A (automático): integridad/enlace (manifiesto Stage 7 + run records
//     Stage 8), quality por registro Stage 4 (sin API viva), security por
//     readiness.json Stage 7, release notes/CHANGELOG, policy-as-code
//     (plan producción read-only, task definition por digest, WAF ALB vía
//     configuration.expressions.references + prueba negativa obligatoria),
//     rollback gate (digest prod/previo + attestation + migraciones), code
//     freeze, waivers y SoD. Un FAIL en A bloquea B y C.
//   B (humano, solo si A pasó): clasificación de riesgo (rutas/labels), quorum
//     de aprobación (approver, allowlist, ≠ autor salvo excepción SoD
//     registrada, ≠ triggerer), digest+commit fijados antes del job,
//     caducidad ≤7 días, SRB solo si riesgo alto, change request obligatorio.
//   C (sellado): release evidence bundle (índice) adjunto a release en BORRADOR
//     (draftRelease=true); un rechazo se conserva en el bundle y bloquea.
// Ruta de emergencia: checklist reducido (waiver de emergencia) + post-revisión.
//
// Uso:
//   node scripts/ci/stage9-governance-gate.mjs --phase a ... --out-dir dir
//     [--error-budget-state <json>] [--priority p0] [--change-type security]
//   node scripts/ci/stage9-governance-gate.mjs --phase b --phase-a dir/phase-a.json ...
//   node scripts/ci/stage9-governance-gate.mjs --phase c --phase-a ... --phase-b ...
// Exit 0 PASS, 1 FAIL, 2 error de uso.
// ============================================================================

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateWaiverExpiry } from './release-readiness-report.mjs';
import {
  evaluateWafIngressManifests,
  evaluateWafIngressPolicy,
  extractIngresses,
} from './policy-waf-ingress.mjs';

export const GOVERNANCE_KIND = 'stage9-governance-gate';
export const BUNDLE_KIND = 'stage9-release-evidence-bundle';
export const APPROVAL_MAX_AGE_DAYS = 7;
export const ERROR_BUDGET_STATE_KIND = 'stage11-error-budget-state';
export const ERROR_BUDGET_MAX_STATE_AGE_HOURS = 24;
export const HUMAN_APPROVAL_SECTIONS = [
  'integrity',
  'link',
  'quality',
  'security',
  'releaseNotes',
  'policy',
  'rollback',
  'codeFreeze',
  'waivers',
  'sod',
];
export const HIGH_RISK_LABELS = [
  'risk:high',
  'srb',
  'security',
  'breaking-change',
];
export const HIGH_RISK_PATH_PATTERNS = [
  /(^|\/)(auth|authentication|authorization)(\/|$)/i,
  /(^|\/)(payment|payments|billing)(\/|$)/i,
  /(^|\/)iam(\/|$)/i,
  /^infrastructure\//i,
  /(^|\/)terraform(\/|$)/i,
  /(^|\/)migrations?(\/|$)/i,
  /(^|\/)(deploy\/.*ingress|.*ingress.*\.ya?ml$)/i,
];

const SHA256_RE = /^[0-9a-f]{64}$/;
const DIGEST_IMAGE_RE = /@sha256:[0-9a-f]{64}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function lower(value) {
  return normalizeText(value).toLowerCase();
}

function isHex64(value) {
  return typeof value === 'string' && SHA256_RE.test(value);
}

function isDateOnly(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isValidIso(value) {
  return (
    typeof value === 'string' &&
    value.trim() !== '' &&
    !Number.isNaN(Date.parse(value))
  );
}

function todayFrom(value) {
  if (typeof value === 'string' && isDateOnly(value.trim()))
    return value.trim();
  return new Date().toISOString().slice(0, 10);
}

function dateOnlyFrom(value) {
  if (!value) return null;
  if (typeof value === 'string' && isDateOnly(value.trim()))
    return value.trim();
  const parsed = Date.parse(value);
  return Number.isNaN(parsed)
    ? null
    : new Date(parsed).toISOString().slice(0, 10);
}

export function sha256File(filePath) {
  return crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.resolve(filePath)))
    .digest('hex');
}

function normalizeWaiverEntries(waivers) {
  if (Array.isArray(waivers)) return waivers;
  if (Array.isArray(waivers?.entries)) return waivers.entries;
  return [];
}

function isActiveWaiver(entry, today) {
  if (!entry || typeof entry !== 'object') return false;
  const deadline = dateOnlyFrom(entry.deadline);
  return Boolean(deadline && deadline >= today);
}

function walkFiles(
  inputDirs = [],
  acc = { byRel: new Map(), byBase: new Map() }
) {
  for (const dir of inputDirs) {
    if (!dir) continue;
    const root = path.resolve(dir);
    if (!fs.existsSync(root)) continue;
    const walk = (current, relBase) => {
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const abs = path.join(current, entry.name);
        const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          if (entry.name === 'node_modules' || entry.name === '.git') continue;
          walk(abs, rel);
        } else if (entry.isFile()) {
          acc.byRel.set(rel.replace(/\\/g, '/'), abs);
          const base = path.posix.basename(rel.replace(/\\/g, '/'));
          if (!acc.byBase.has(base)) acc.byBase.set(base, []);
          acc.byBase.get(base).push(abs);
        }
      }
    };
    walk(root, '');
  }
  return acc;
}

function findFile(index, relPath) {
  const normalized = String(relPath ?? '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '');
  if (index.byRel.has(normalized)) return index.byRel.get(normalized);
  const suffix = `/${normalized}`;
  const suffixMatches = [...index.byRel.entries()].filter(([key]) =>
    key.endsWith(suffix)
  );
  if (suffixMatches.length === 1) return suffixMatches[0][1];
  const baseMatches = index.byBase.get(path.posix.basename(normalized)) ?? [];
  if (baseMatches.length === 1) return baseMatches[0];
  return null;
}

/** Verifica SHA-256 de cada archivo del manifiesto Stage 7 (fail-closed). */
export function evaluateIntegrity({ manifest, inputDirs = [] } = {}) {
  const errors = [];
  if (!manifest || typeof manifest !== 'object') {
    return {
      status: 'FAIL',
      errors: ['manifiesto de Stage 7 ausente o inválido (fail-closed)'],
      checked: 0,
    };
  }
  const files = Array.isArray(manifest.files) ? manifest.files : [];
  if (files.length === 0) {
    errors.push('manifiesto sin files');
  }
  const index = walkFiles(inputDirs);
  let checked = 0;
  for (const file of files) {
    const relPath = normalizeText(file?.path);
    if (!relPath || !isHex64(file?.sha256)) {
      errors.push(`entrada de manifiesto inválida: ${JSON.stringify(file)}`);
      continue;
    }
    const abs = findFile(index, relPath);
    if (!abs) {
      errors.push(`archivo del manifiesto ausente: ${relPath}`);
      continue;
    }
    const actual = sha256File(abs);
    checked += 1;
    if (actual !== file.sha256) {
      errors.push(
        `SHA-256 distinto para ${relPath}: manifiesto ${file.sha256} != ${actual}`
      );
    }
  }
  return { status: errors.length === 0 ? 'PASS' : 'FAIL', errors, checked };
}

function runRecordErrors(record, index, candidateCommit, candidateDigest) {
  const integrity = [];
  const link = [];
  if (!record || typeof record !== 'object') {
    integrity.push('run record de Stage 8 inválido');
    return { integrity, link };
  }
  if (record.kind !== undefined && record.kind !== 'perf-run-record') {
    integrity.push(`run record con kind inesperado: ${record.kind}`);
  }
  if (
    candidateCommit &&
    normalizeText(record.commit) !== normalizeText(candidateCommit)
  ) {
    link.push(
      `run record commit ${record.commit ?? '(ausente)'} != candidato ${candidateCommit}`
    );
  }
  if (
    candidateDigest &&
    normalizeText(record.digest) !== normalizeText(candidateDigest)
  ) {
    link.push(
      `run record digest ${record.digest ?? '(ausente)'} != candidato ${candidateDigest}`
    );
  }
  const files = record.files ?? {};
  if (
    typeof files !== 'object' ||
    Array.isArray(files) ||
    Object.keys(files).length === 0
  ) {
    integrity.push('run record sin hashes de archivos');
  } else {
    for (const [name, expected] of Object.entries(files)) {
      const abs = findFile(index, name);
      if (!abs) {
        integrity.push(`archivo de run record ausente: ${name}`);
        continue;
      }
      const actual = sha256File(abs);
      if (actual !== expected) {
        integrity.push(
          `SHA-256 distinto para ${name}: run record ${expected} != ${actual}`
        );
      }
    }
  }
  if (record.baselineSha256) {
    const baselineFiles = index.byBase.get('baseline.json') ?? [];
    const baselineAbs = baselineFiles[0] ?? findFile(index, 'baseline.json');
    if (!baselineAbs) {
      integrity.push('baseline.json ausente para verificar baselineSha256');
    } else if (sha256File(baselineAbs) !== record.baselineSha256) {
      integrity.push(
        'SHA-256 de baseline.json != baselineSha256 del run record'
      );
    }
  }
  return { integrity, link };
}

/** Verifica run records de Stage 8: hashes y enlace commit+digest. */
export function evaluateRunRecords({
  runRecords = [],
  inputDirs = [],
  candidateCommit = '',
  candidateDigest = '',
} = {}) {
  const records = Array.isArray(runRecords) ? runRecords : [];
  const integrityErrors = [];
  const linkErrors = [];
  if (records.length === 0) {
    integrityErrors.push('sin perf-run-record de Stage 8 (fail-closed)');
  }
  const index = walkFiles(inputDirs);
  for (const record of records) {
    const result = runRecordErrors(
      record,
      index,
      candidateCommit,
      candidateDigest
    );
    integrityErrors.push(...result.integrity);
    linkErrors.push(...result.link);
  }
  return {
    records: records.length,
    integrityErrors,
    linkErrors,
  };
}

/** Enlace exacto del manifiesto Stage 7: commit + digest == candidato. */
export function evaluateManifestLink({
  manifest,
  candidateCommit = '',
  candidateDigest = '',
} = {}) {
  const errors = [];
  if (!manifest || typeof manifest !== 'object') {
    return [
      'manifiesto de Stage 7 ausente: enlace commit+digest no verificable',
    ];
  }
  if (
    !candidateCommit ||
    normalizeText(manifest.commitSha) !== normalizeText(candidateCommit)
  ) {
    errors.push(
      `manifest commitSha ${manifest.commitSha ?? '(ausente)'} != candidato ${candidateCommit || '(ausente)'}`
    );
  }
  if (
    !candidateDigest ||
    normalizeText(manifest.imageDigest) !== normalizeText(candidateDigest)
  ) {
    errors.push(
      `manifest imageDigest ${manifest.imageDigest ?? '(ausente)'} != candidato ${candidateDigest || '(ausente)'}`
    );
  }
  return errors;
}

/** Quality por registro de Stage 4 (no API viva). */
export function evaluateQualityRecord({ record, candidateCommit = '' } = {}) {
  if (!record || typeof record !== 'object') {
    return {
      status: 'FAIL',
      informative: false,
      errors: ['quality record de Stage 4 ausente o inválido (fail-closed)'],
      analysisId: null,
      alertStatus: null,
      commit: null,
    };
  }
  const analysisId = normalizeText(record.analysisId ?? record.analysis_id);
  const alertStatus = normalizeText(record.alert_status ?? record.alertStatus);
  const commit = normalizeText(record.commit ?? record.commitSha);
  const informative =
    record.informative === true ||
    record.binding === false ||
    lower(record.mode) === 'informative' ||
    lower(record.gateMode) === 'informative';
  const errors = [];
  if (!analysisId) errors.push('quality record sin analysisId');
  if (!alertStatus) errors.push('quality record sin alert_status');
  if (!commit) errors.push('quality record sin commit');
  if (candidateCommit && commit && commit !== normalizeText(candidateCommit)) {
    errors.push(
      `quality record commit ${commit} != candidato ${candidateCommit}`
    );
  }
  let status;
  if (informative) {
    status = 'INFORMATIVE';
    errors.push(
      'Stage 4 quality gate todavía informativo: registrado como informativo, no PASS (fail-closed)'
    );
  } else if (['ok', 'pass', 'passed'].includes(alertStatus.toLowerCase())) {
    status = errors.length === 0 ? 'PASS' : 'FAIL';
  } else {
    status = 'FAIL';
    errors.push(`quality alert_status ${alertStatus || '(ausente)'} no es OK`);
  }
  return {
    status,
    informative,
    errors,
    analysisId: analysisId || null,
    alertStatus: alertStatus || null,
    commit: commit || null,
  };
}

/** Security por sección security de readiness.json de Stage 7. */
export function evaluateSecurityReadiness({
  readiness,
  waiverEntries = [],
  today,
} = {}) {
  const day = todayFrom(today);
  if (!readiness || typeof readiness !== 'object') {
    return {
      status: 'FAIL',
      errors: ['readiness.json de Stage 7 ausente o inválido (fail-closed)'],
      gates: [],
      dast: null,
      prowler: 'unknown',
    };
  }
  const security = readiness.categories?.security;
  if (!security || typeof security !== 'object') {
    return {
      status: 'FAIL',
      errors: ['readiness.json sin sección security (fail-closed)'],
      gates: [],
      dast: null,
      prowler: 'unknown',
    };
  }
  const errors = [];
  const gates = Array.isArray(security.gates) ? security.gates : [];
  const badGates = gates
    .filter((gate) => gate && gate.result !== 'PASS')
    .map(
      (gate) => `${gate.name ?? '(sin nombre)'} (${gate.result ?? 'missing'})`
    );
  if (security.result !== 'PASS') {
    errors.push(
      `security en readiness.json: ${security.result ?? 'missing'}${badGates.length ? ` — ${badGates.join(', ')}` : ''}`
    );
  }
  const dastSource = security.dast ?? security.findings ?? {};
  const high = Number(dastSource.newHigh ?? dastSource.high ?? 0) || 0;
  const critical =
    Number(dastSource.newCritical ?? dastSource.critical ?? 0) || 0;
  const waivers = normalizeWaiverEntries(waiverEntries);
  const dastWaiver = waivers.find(
    (waiver) =>
      isActiveWaiver(waiver, day) &&
      (lower(waiver.type) === 'dast' ||
        lower(waiver.tool) === 'dast' ||
        /dast|zap/i.test(`${waiver.id ?? ''} ${waiver.description ?? ''}`))
  );
  if ((high > 0 || critical > 0) && !dastWaiver) {
    errors.push(
      `DAST High/Critical sin waiver activo (high=${high}, critical=${critical})`
    );
  }
  const hasProwler = gatesMentionProwler(security);
  return {
    status: errors.length === 0 ? 'PASS' : 'FAIL',
    errors,
    gates: gates.map((gate) => ({
      name: gate?.name ?? null,
      result: gate?.result ?? null,
    })),
    dast: { high, critical, waived: Boolean(dastWaiver) },
    prowler: hasProwler ? 'advisory' : 'not-listed',
  };
}

function gatesMentionProwler(security) {
  const text = JSON.stringify(security ?? {});
  return /prowler/i.test(text);
}

/** Release Notes + CHANGELOG corresponden a la versión candidata. */
export function evaluateReleaseNotes({
  version,
  releaseNotes,
  changelog,
} = {}) {
  const errors = [];
  const normalizedVersion = normalizeText(version).replace(/^v/i, '');
  if (!normalizedVersion) {
    errors.push('versión candidata ausente (--version)');
  }
  const notes = typeof releaseNotes === 'string' ? releaseNotes : '';
  const log = typeof changelog === 'string' ? changelog : '';
  if (notes.trim() === '') {
    errors.push('release notes ausentes (fail-closed)');
  } else if (normalizedVersion && !notes.includes(normalizedVersion)) {
    errors.push(`release notes no mencionan la versión ${normalizedVersion}`);
  }
  if (log.trim() === '') {
    errors.push('CHANGELOG ausente (fail-closed)');
  } else if (normalizedVersion) {
    const escaped = normalizedVersion.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const heading = new RegExp(`^#{1,3}\\s+\\[?v?${escaped}(?:\\]|\\s|$)`, 'm');
    if (!heading.test(log)) {
      errors.push(`CHANGELOG sin entrada para la versión ${normalizedVersion}`);
    }
  }
  return {
    status: errors.length === 0 ? 'PASS' : 'FAIL',
    version: normalizedVersion || null,
    errors,
  };
}

function countWafReferences(node, seen = new Set()) {
  if (!node || typeof node !== 'object') return 0;
  if (seen.has(node)) return 0;
  seen.add(node);
  let count = 0;
  if (Array.isArray(node)) {
    for (const item of node) count += countWafReferences(item, seen);
    return count;
  }
  if (Array.isArray(node.references)) {
    for (const reference of node.references) {
      const text = Array.isArray(reference)
        ? reference.join('.')
        : String(reference ?? '');
      if (text.includes('aws_wafv2_web_acl')) count += 1;
    }
  }
  for (const value of Object.values(node)) {
    if (value && typeof value === 'object') {
      count += countWafReferences(value, seen);
    }
  }
  return count;
}

/** Policy-as-code: plan read-only, task definition por digest, WAF + prueba negativa. */
export function evaluatePolicyAsCode({
  plan,
  taskDefinition,
  wafManifestInputs = null,
} = {}) {
  const errors = [];
  const checks = {};

  // 1. Production plan (read-only): no delete/replace destructivo.
  if (!plan || typeof plan !== 'object') {
    errors.push('plan de producción ausente o inválido (fail-closed)');
    checks.plan = { status: 'FAIL' };
    checks.wafReferences = 0;
  } else {
    const changes = Array.isArray(plan.resource_changes)
      ? plan.resource_changes
      : null;
    if (!changes) {
      errors.push(
        'plan de producción inválido: falta resource_changes (terraform show -json)'
      );
      checks.plan = { status: 'FAIL' };
    } else {
      const destructive = changes
        .filter((change) =>
          Array.isArray(change?.change?.actions)
            ? change.change.actions.includes('delete')
            : false
        )
        .map((change) => change.address ?? '(sin address)');
      for (const address of destructive) {
        errors.push(
          `plan de producción contiene acción destructiva (delete): ${address}`
        );
      }
      checks.plan = {
        status: destructive.length === 0 ? 'PASS' : 'FAIL',
        resources: changes.length,
        destructive,
      };
    }
    const refs = countWafReferences(plan.configuration);
    checks.wafReferences = refs;
    if (refs === 0) {
      errors.push(
        'asociación WAF del ALB no verificable vía configuration.expressions.references (fail-closed)'
      );
    }
  }

  // 2. Rendered task definition: imagen solo por digest.
  if (!taskDefinition || typeof taskDefinition !== 'object') {
    errors.push('task definition renderizada ausente o inválida (fail-closed)');
    checks.taskDefinition = { status: 'FAIL' };
  } else {
    const containers = Array.isArray(taskDefinition.containerDefinitions)
      ? taskDefinition.containerDefinitions
      : [];
    const badImages = containers
      .filter(
        (container) => !DIGEST_IMAGE_RE.test(String(container?.image ?? ''))
      )
      .map((container) => container?.name ?? '(sin nombre)');
    if (containers.length === 0) {
      errors.push('task definition sin containerDefinitions');
    }
    for (const name of badImages) {
      errors.push(
        `task definition: container "${name}" con imagen no fijada por digest`
      );
    }
    checks.taskDefinition = {
      status: containers.length > 0 && badImages.length === 0 ? 'PASS' : 'FAIL',
      containers: containers.length,
      badImages,
    };
  }

  // 3. WAF: prueba negativa obligatoria + manifests reales si se aportan.
  const synthetic = extractIngresses([
    {
      apiVersion: 'networking.k8s.io/v1',
      kind: 'Ingress',
      metadata: { name: 'negative-test', namespace: 'negative' },
      spec: { ingressClassName: 'alb' },
    },
  ]);
  const negative = evaluateWafIngressPolicy({ ingresses: synthetic });
  checks.wafNegativeTest = {
    status: negative.verdict === 'FAIL' ? 'PASS' : 'FAIL',
  };
  if (negative.verdict !== 'FAIL') {
    errors.push(
      'prueba negativa WAF falló: la política no detecta Ingress alb sin wafv2-acl-arn'
    );
  }
  if (wafManifestInputs) {
    const inputs = Array.isArray(wafManifestInputs)
      ? wafManifestInputs
      : [wafManifestInputs];
    const manifests = evaluateWafIngressManifests({ inputPaths: inputs });
    checks.wafManifests = {
      status: manifests.verdict,
      scannedFiles: manifests.scannedFiles,
      checkedIngresses: manifests.checkedIngresses,
    };
    if (manifests.verdict !== 'PASS') {
      errors.push(...manifests.errors);
    }
  } else {
    checks.wafManifests = { status: 'N/A' };
  }

  return {
    status: errors.length === 0 ? 'PASS' : 'FAIL',
    errors,
    checks,
  };
}

/** Clasifica una migración: expand | destructive | contract. */
export function classifyMigration(entry) {
  const name = normalizeText(entry?.name ?? entry?.id ?? entry?.migration);
  const phase = lower(entry?.phase ?? entry?.type ?? entry?.classification);
  const sql = String(entry?.sql ?? entry?.content ?? '');
  if (phase === 'contract' || phase === 'destructive' || phase === 'expand') {
    return {
      name,
      phase,
      destructive:
        phase === 'destructive' ||
        /drop\s+(table|column|index|constraint|schema)|truncate\s+table/i.test(
          sql
        ),
    };
  }
  if (entry?.destructive === true)
    return { name, phase: 'destructive', destructive: true };
  if (
    /drop\s+(table|column|index|constraint|schema)|truncate\s+table|delete\s+from/i.test(
      sql
    )
  ) {
    return { name, phase: 'destructive', destructive: true };
  }
  if (phase === '' && sql.trim() === '') {
    return { name, phase: 'unknown', destructive: false };
  }
  return { name, phase: phase || 'expand', destructive: false };
}

/** Rollback gate: digest vigente/previo, attestation, migraciones expand-only. */
export function evaluateRollbackGate({
  deploymentRecord,
  migrations = [],
  waiverEntries = [],
  today,
} = {}) {
  const day = todayFrom(today);
  const errors = [];
  const currentDigest = normalizeText(
    deploymentRecord?.imageDigest ?? deploymentRecord?.currentDigest
  );
  const previousDigest = normalizeText(
    deploymentRecord?.previousImageDigest ?? deploymentRecord?.previousDigest
  );
  if (!deploymentRecord || typeof deploymentRecord !== 'object') {
    errors.push(
      'Deployment event record de Stage 10 ausente (fail-closed): digest de producción vigente no verificable'
    );
  } else {
    if (!currentDigest)
      errors.push('Deployment event record sin digest de producción vigente');
    if (!previousDigest)
      errors.push('Deployment event record sin digest anterior');
    if (deploymentRecord.previousRetained !== true) {
      errors.push('digest anterior no retenido (Stage 11 no debe purgarlo)');
    }
    if (deploymentRecord.previousAttestationVerified !== true) {
      errors.push('attestation del digest anterior no verificada');
    }
  }

  const waivers = normalizeWaiverEntries(waiverEntries);
  const list = Array.isArray(migrations)
    ? migrations
    : Array.isArray(migrations?.migrations)
      ? migrations.migrations
      : null;
  const classified = [];
  if (!list) {
    errors.push('clasificación de migraciones ausente (fail-closed)');
  } else {
    for (const raw of list) {
      const migration = classifyMigration(raw);
      if (!migration.name) {
        errors.push('migración sin nombre');
        continue;
      }
      if (migration.phase === 'unknown') {
        errors.push(
          `migración sin clasificar (expand-only): ${migration.name}`
        );
      }
      if (migration.phase === 'contract') {
        errors.push(
          `migración contract "${migration.name}" debe ser una release aparte (fase contract)`
        );
      }
      if (migration.destructive) {
        const waiver = waivers.find(
          (entry) =>
            isActiveWaiver(entry, day) &&
            (normalizeText(entry.id) === migration.name ||
              normalizeText(entry.migration) === migration.name ||
              lower(entry.type) === 'migration-destructive')
        );
        migration.waived = Boolean(waiver);
        if (!waiver) {
          errors.push(
            `migración destructiva "${migration.name}" sin waiver activo`
          );
        }
      }
      classified.push(migration);
    }
  }

  return {
    status: errors.length === 0 ? 'PASS' : 'FAIL',
    errors,
    currentDigest: currentDigest || null,
    previousDigest: previousDigest || null,
    migrations: classified,
  };
}

/** Error budget state (change cd-stage11-slo-error-budget): freeze si el
 * budget consumido supera 100% (salvo P0/security); postmortem obligatorio si
 * un incidente consume >20% del budget. */
export function evaluateErrorBudgetGate({
  state,
  labels = [],
  priority = '',
  changeType = '',
  now = new Date(),
} = {}) {
  const base = {
    status: 'PASS',
    active: false,
    exhausted: false,
    exempt: false,
    exemptCategory: null,
    budgetConsumedPercent: null,
    generatedAt: null,
    postmortemRequired: false,
    postmortemPending: [],
    errors: [],
  };
  if (state === null || state === undefined) return base;
  if (typeof state !== 'object' || Array.isArray(state)) {
    return {
      ...base,
      status: 'FAIL',
      errors: ['error-budget-state inválido (fail-closed)'],
    };
  }
  const errors = [];
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  if (Number.isNaN(nowMs)) {
    errors.push('fecha --now inválida para error budget');
  }
  if (state.kind !== ERROR_BUDGET_STATE_KIND) {
    errors.push(`error-budget-state.kind debe ser ${ERROR_BUDGET_STATE_KIND}`);
  }
  const generatedMs = Date.parse(state.generatedAt ?? '');
  if (Number.isNaN(generatedMs)) {
    errors.push('error-budget-state sin generatedAt válido');
  } else if (!Number.isNaN(nowMs)) {
    if (nowMs - generatedMs > ERROR_BUDGET_MAX_STATE_AGE_HOURS * 3600 * 1000) {
      errors.push(
        `error-budget-state vencido (> ${ERROR_BUDGET_MAX_STATE_AGE_HOURS}h)`
      );
    } else if (generatedMs - nowMs > 5 * 60 * 1000) {
      errors.push('error-budget-state generado en el futuro');
    }
  }
  const windowDays = Number(state.windowDays);
  if (!Number.isFinite(windowDays) || windowDays < 28 || windowDays > 30) {
    errors.push('error-budget-state.windowDays debe estar entre 28 y 30');
  }
  const consumed = Number(state.budgetConsumedPercent);
  if (!Number.isFinite(consumed) || consumed < 0) {
    errors.push('error-budget-state.budgetConsumedPercent inválido');
  }
  const exhausted = Number.isFinite(consumed) && consumed > 100;
  const incidents = Array.isArray(state.incidents) ? state.incidents : [];
  const pendingIncidents = [];
  let incidentExceeded = false;
  for (const incident of incidents) {
    const pct = Number(incident?.budgetPercent);
    if (Number.isFinite(pct) && pct > 20) {
      incidentExceeded = true;
      const completed = Boolean(
        incident?.postmortemCompletedAt &&
        !Number.isNaN(Date.parse(incident.postmortemCompletedAt))
      );
      if (!completed) pendingIncidents.push(incident?.id ?? '(sin id)');
    }
  }
  const postmortemMandated =
    state.postmortemMandated === true || incidentExceeded;
  const postmortemPending =
    pendingIncidents.length > 0 || state.requiredPostmortemPending === true;
  if (postmortemPending) {
    errors.push(
      `postmortem obligatorio pendiente (incidente >20% del error budget): ${pendingIncidents.length > 0 ? pendingIncidents.join(', ') : 'ver error-budget-state'}`
    );
  }
  const normalizedLabels = (
    Array.isArray(labels) ? labels : String(labels).split(/[\n,;]+/)
  )
    .map((value) => lower(value))
    .filter(Boolean);
  let exemptCategory = null;
  if (lower(priority) === 'p0' || normalizedLabels.includes('p0')) {
    exemptCategory = 'P0';
  } else if (
    lower(changeType) === 'security' ||
    normalizedLabels.some((label) =>
      ['security', 'security-fix', 'security_fix'].includes(label)
    )
  ) {
    exemptCategory = 'security';
  }
  if (exhausted && !exemptCategory) {
    errors.push(
      `error budget agotado (${consumed}% > 100%): freeze activo; solo cambios P0/security permitidos`
    );
  }
  return {
    status: errors.length === 0 ? 'PASS' : 'FAIL',
    active: exhausted,
    exhausted,
    exempt: Boolean(exemptCategory),
    exemptCategory,
    budgetConsumedPercent: Number.isFinite(consumed) ? consumed : null,
    generatedAt: state.generatedAt ?? null,
    postmortemRequired: postmortemMandated,
    postmortemPending: postmortemPending ? pendingIncidents : [],
    errors,
  };
}

/** Code freeze: ventana activa requiere excepción explícita y acotada. */
export function evaluateCodeFreeze({ config, now = new Date() } = {}) {
  if (config === null || config === undefined) {
    return {
      status: 'PASS',
      active: false,
      exception: null,
      errors: [],
    };
  }
  if (typeof config !== 'object' || Array.isArray(config)) {
    return {
      status: 'FAIL',
      active: false,
      exception: null,
      errors: ['config de code freeze inválida (fail-closed)'],
    };
  }
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  if (Number.isNaN(nowMs)) {
    return {
      status: 'FAIL',
      active: false,
      exception: null,
      errors: ['fecha --now inválida para code freeze'],
    };
  }
  const windows = Array.isArray(config.windows) ? config.windows : [];
  const errors = [];
  let activeWindow = null;
  for (const window of windows) {
    const start = Date.parse(window?.start ?? '');
    const end = Date.parse(window?.end ?? '');
    if (Number.isNaN(start) || Number.isNaN(end) || start > end) {
      errors.push(`ventana de freeze inválida: ${JSON.stringify(window)}`);
      continue;
    }
    if (nowMs >= start && nowMs <= end) activeWindow = window;
  }
  if (!activeWindow) {
    return {
      status: errors.length === 0 ? 'PASS' : 'FAIL',
      active: false,
      exception: null,
      errors,
    };
  }
  const exceptions = Array.isArray(config.exceptions) ? config.exceptions : [];
  const exception =
    exceptions.find((candidate) => {
      const approvedBy = normalizeText(candidate?.approvedBy);
      const reason = normalizeText(candidate?.reason);
      const end = Date.parse(candidate?.end ?? '');
      const start = candidate?.start
        ? Date.parse(candidate.start)
        : Date.parse(activeWindow.start);
      if (!approvedBy || !reason) return false;
      if (Number.isNaN(end) || Number.isNaN(start) || start > end) return false;
      if (end - start > DAY_MS * 14) return false;
      return nowMs >= start && nowMs <= end;
    }) ?? null;
  if (!exception) {
    errors.push(
      `freeze activo sin excepción aprobada y acotada: ${activeWindow.reason ?? activeWindow.start}`
    );
  }
  return {
    status: errors.length === 0 ? 'PASS' : 'FAIL',
    active: true,
    exception,
    errors,
  };
}

/** Waivers: ninguno vencido en el registro de Stage 7. */
export function evaluateWaivers({ waiverEntries = [], today } = {}) {
  const day = todayFrom(today);
  const valid =
    Array.isArray(waiverEntries) || Array.isArray(waiverEntries?.entries);
  const entries = normalizeWaiverEntries(waiverEntries);
  if (!valid) {
    return {
      status: 'FAIL',
      errors: ['waiver-register de Stage 7 ausente o inválido (fail-closed)'],
      expired: [],
      count: 0,
    };
  }
  const result = evaluateWaiverExpiry(entries, { today: day });
  return {
    status: result.ok ? 'PASS' : 'FAIL',
    errors: result.errors ?? [],
    expired: result.expired ?? [],
    count: entries.length,
  };
}

/** SoD: aprobador == autor exige excepción registrada en el registro. */
export function evaluateSod({
  waiverEntries = [],
  approver = '',
  author = '',
  today,
} = {}) {
  const day = todayFrom(today);
  const a = lower(approver);
  const b = lower(author);
  if (!a || !b || a !== b) {
    return {
      status: 'PASS',
      errors: [],
      applicable: false,
      sodException: null,
    };
  }
  const entries = normalizeWaiverEntries(waiverEntries);
  const sodException =
    entries.find(
      (entry) =>
        isActiveWaiver(entry, day) &&
        (lower(entry.type) === 'sod-exception' ||
          /^sod-/i.test(normalizeText(entry.id))) &&
        normalizeText(entry.owner) &&
        normalizeText(entry.deadline) &&
        normalizeText(entry.reason)
    ) ?? null;
  return {
    status: sodException ? 'PASS' : 'FAIL',
    errors: sodException
      ? []
      : [
          `SoD: aprobador ${approver} == autor ${author} sin excepción de separación de funciones registrada`,
        ],
    applicable: true,
    sodException,
  };
}

/** Clasificación de riesgo automática (diseño propio): rutas/labels/señales. */
export function classifyRisk({
  changedPaths = [],
  labels = [],
  destructiveMigrations = false,
  publicIngress = false,
} = {}) {
  const reasons = [];
  const paths = (Array.isArray(changedPaths) ? changedPaths : [])
    .map((item) => normalizeText(item))
    .filter(Boolean);
  for (const filePath of paths) {
    const normalized = filePath.replace(/\\/g, '/');
    for (const pattern of HIGH_RISK_PATH_PATTERNS) {
      if (pattern.test(normalized)) {
        reasons.push(`path:${normalized}`);
        break;
      }
    }
  }
  const normalizedLabels = (Array.isArray(labels) ? labels : []).map(lower);
  for (const label of HIGH_RISK_LABELS) {
    if (normalizedLabels.includes(label)) reasons.push(`label:${label}`);
  }
  if (destructiveMigrations) reasons.push('destructive-migration');
  if (publicIngress) reasons.push('public-ingress');
  const unique = [...new Set(reasons)];
  return {
    risk: unique.length > 0 ? 'high' : 'standard',
    reasons: unique,
  };
}

function flattenChangedPaths(input) {
  if (Array.isArray(input)) return input;
  if (typeof input === 'string')
    return input
      .split(/[\n,;]+/)
      .map((entry) => entry.trim())
      .filter(Boolean);
  return [];
}

function flattenLabels(input) {
  if (Array.isArray(input)) return input;
  if (typeof input === 'string')
    return input
      .split(/[\n,;]+/)
      .map((entry) => entry.trim())
      .filter(Boolean);
  return [];
}

function section(status, errors, extra = {}) {
  return { status, errors: [...errors], ...extra };
}

/** Fase A: verificaciones automáticas fail-closed. */
export function evaluatePhaseA({
  candidateCommit = '',
  candidateDigest = '',
  manifest = null,
  inputDirs = [],
  runRecords = [],
  qualityRecord = null,
  readiness = null,
  waiverRegister = null,
  today,
  version = '',
  releaseNotes = '',
  changelog = '',
  plan = null,
  taskDefinition = null,
  wafManifestInputs = null,
  deploymentRecord = null,
  migrations = null,
  codeFreeze = null,
  errorBudgetState = null,
  changePriority = '',
  changeType = '',
  now = new Date(),
  changedPaths = [],
  labels = [],
  author = '',
  approver = '',
  emergency = false,
} = {}) {
  const day = todayFrom(today);
  const waiverEntries = normalizeWaiverEntries(waiverRegister);
  const sections = {};

  const integrity = evaluateIntegrity({ manifest, inputDirs });
  const runRecordEval = evaluateRunRecords({
    runRecords,
    inputDirs,
    candidateCommit,
    candidateDigest,
  });
  sections.integrity = section(
    integrity.errors.length === 0 && runRecordEval.integrityErrors.length === 0
      ? 'PASS'
      : 'FAIL',
    [...integrity.errors, ...runRecordEval.integrityErrors],
    { checkedFiles: integrity.checked, runRecords: runRecordEval.records }
  );

  const linkErrors = [
    ...evaluateManifestLink({ manifest, candidateCommit, candidateDigest }),
    ...runRecordEval.linkErrors,
  ];
  sections.link = section(
    linkErrors.length === 0 ? 'PASS' : 'FAIL',
    linkErrors,
    { commit: candidateCommit || null, digest: candidateDigest || null }
  );

  const quality = evaluateQualityRecord({
    record: qualityRecord,
    candidateCommit,
  });
  sections.quality = section(quality.status, quality.errors, {
    informative: quality.informative,
    analysisId: quality.analysisId,
    alertStatus: quality.alertStatus,
  });

  const security = evaluateSecurityReadiness({
    readiness,
    waiverEntries,
    today: day,
  });
  sections.security = section(security.status, security.errors, {
    gates: security.gates,
    dast: security.dast,
    prowler: security.prowler,
  });

  const notes = evaluateReleaseNotes({ version, releaseNotes, changelog });
  sections.releaseNotes = section(notes.status, notes.errors, {
    version: notes.version,
  });

  const policy = evaluatePolicyAsCode({
    plan,
    taskDefinition,
    wafManifestInputs,
  });
  sections.policy = section(policy.status, policy.errors, {
    checks: policy.checks,
  });

  const rollback = evaluateRollbackGate({
    deploymentRecord,
    migrations,
    waiverEntries,
    today: day,
  });
  sections.rollback = section(rollback.status, rollback.errors, {
    currentDigest: rollback.currentDigest,
    previousDigest: rollback.previousDigest,
    migrations: rollback.migrations,
  });

  const freeze = evaluateCodeFreeze({ config: codeFreeze, now });
  const errorBudget = evaluateErrorBudgetGate({
    state: errorBudgetState,
    labels: flattenLabels(labels),
    priority: changePriority,
    changeType,
    now,
  });
  const freezeErrors = [...freeze.errors, ...errorBudget.errors];
  sections.codeFreeze = section(
    freezeErrors.length === 0 ? 'PASS' : 'FAIL',
    freezeErrors,
    {
      active: freeze.active || errorBudget.active,
      exception: freeze.exception,
      errorBudget: {
        active: errorBudget.active,
        exhausted: errorBudget.exhausted,
        exempt: errorBudget.exempt,
        exemptCategory: errorBudget.exemptCategory,
        budgetConsumedPercent: errorBudget.budgetConsumedPercent,
        postmortemRequired: errorBudget.postmortemRequired,
        postmortemPending: errorBudget.postmortemPending,
      },
    }
  );

  const waivers = evaluateWaivers({
    waiverEntries: waiverRegister,
    today: day,
  });
  sections.waivers = section(waivers.status, waivers.errors, {
    count: waivers.count,
    expired: waivers.expired,
  });

  const sod = evaluateSod({
    waiverEntries,
    approver,
    author,
    today: day,
  });
  sections.sod = section(sod.status, sod.errors, {
    applicable: sod.applicable,
    sodException: sod.sodException,
  });

  const destructiveMigrations = (rollback.migrations ?? []).some(
    (migration) => migration.destructive
  );
  const publicIngress = flattenChangedPaths(changedPaths).some((filePath) =>
    /(^|\/)(deploy\/.*ingress|.*ingress.*\.ya?ml$)/i.test(
      String(filePath).replace(/\\/g, '/')
    )
  );
  const risk = classifyRisk({
    changedPaths: flattenChangedPaths(changedPaths),
    labels: flattenLabels(labels),
    destructiveMigrations,
    publicIngress,
  });

  const errors = [];
  const seen = new Set();
  for (const value of Object.values(sections)) {
    if (value.status === 'PASS') continue;
    for (const error of value.errors ?? []) {
      if (!seen.has(error)) {
        seen.add(error);
        errors.push(error);
      }
    }
  }
  const verdict = Object.values(sections).every(
    (value) => value.status === 'PASS'
  )
    ? 'PASS'
    : 'FAIL';

  return {
    version: 1,
    kind: GOVERNANCE_KIND,
    phase: 'A',
    generatedAt:
      now instanceof Date ? now.toISOString() : new Date(now).toISOString(),
    verdict,
    status: verdict,
    candidate: {
      commit: candidateCommit || null,
      digest: candidateDigest || null,
      version: notes.version,
    },
    emergency: emergency === true,
    risk,
    sections,
    errors,
    stageB: {
      required: true,
      requested: verdict === 'PASS',
      highRisk: risk.risk === 'high',
      srbRequired: risk.risk === 'high',
      checklist: emergency === true ? 'reduced' : 'full',
      postReviewRequired: emergency === true,
    },
  };
}

/** Fase B: aprobación humana (solo si A pasó). */
export function evaluatePhaseB({
  phaseA,
  approval = null,
  now = new Date(),
  approvalMaxAgeDays = APPROVAL_MAX_AGE_DAYS,
  author = '',
} = {}) {
  if (!phaseA || phaseA.verdict !== 'PASS') {
    return {
      version: 1,
      kind: GOVERNANCE_KIND,
      phase: 'B',
      generatedAt:
        now instanceof Date ? now.toISOString() : new Date(now).toISOString(),
      verdict: 'FAIL',
      status: 'FAIL',
      approvalRequested: false,
      errors: ['A falló (fail-closed): la aprobación humana B no se solicita'],
      risk: phaseA?.risk ?? null,
      srbRequired: Boolean(phaseA?.stageB?.srbRequired),
      changeRecord: null,
    };
  }
  const maxAge = Number(approvalMaxAgeDays);
  const maxDays =
    Number.isFinite(maxAge) && maxAge > 0 ? maxAge : APPROVAL_MAX_AGE_DAYS;
  if (!approval || typeof approval !== 'object') {
    return {
      version: 1,
      kind: GOVERNANCE_KIND,
      phase: 'B',
      generatedAt:
        now instanceof Date ? now.toISOString() : new Date(now).toISOString(),
      verdict: 'FAIL',
      status: 'FAIL',
      approvalRequested: true,
      errors: [
        'B solicitada y no concedida: approval record ausente (fail-closed)',
      ],
      risk: phaseA.risk,
      srbRequired: phaseA.risk?.risk === 'high',
      changeRecord: null,
    };
  }
  const errors = [];
  const approver = normalizeText(approval.approver);
  const actor = normalizeText(approval.actor ?? approval.triggerer);
  const approvalAuthor = normalizeText(
    approval.author ?? approval.commitAuthor ?? author
  );
  const commit = normalizeText(approval.commit ?? approval.commitSha);
  const digest = normalizeText(approval.digest ?? approval.imageDigest);
  const changeRecord = normalizeText(
    approval.changeRecord ?? approval.changeRequest ?? approval.issue
  );
  const approvedAtRaw = approval.approvedAt ?? approval.generatedAt;
  const approved = approval.approved === true && approval.status !== 'rejected';
  const highRisk = phaseA.risk?.risk === 'high';

  if (!approver) errors.push('approval sin aprobador');
  if (!approved) errors.push('aprobación no concedida o rechazada');
  if (approver && approvalAuthor && lower(approver) === lower(approvalAuthor)) {
    const sod =
      approval.sodException ?? phaseA.sections?.sod?.sodException ?? null;
    if (
      !sod ||
      !normalizeText(sod.owner) ||
      !normalizeText(sod.deadline) ||
      !normalizeText(sod.reason)
    ) {
      errors.push(
        'self-review: aprobador == autor sin excepción SoD registrada'
      );
    }
  }
  if (approver && actor && lower(approver) === lower(actor)) {
    errors.push('aprobador == quien dispara (triggerer): no permitido');
  }
  if (!commit || commit !== normalizeText(phaseA.candidate?.commit)) {
    errors.push(
      `approval commit ${commit || '(ausente)'} != candidato ${phaseA.candidate?.commit ?? '(ausente)'}`
    );
  }
  if (!digest || digest !== normalizeText(phaseA.candidate?.digest)) {
    errors.push(
      `approval digest ${digest || '(ausente)'} != candidato ${phaseA.candidate?.digest ?? '(ausente)'}`
    );
  }
  if (!changeRecord) {
    errors.push('change request ausente (Issue con plantilla: ID de cambio)');
  }
  if (highRisk && approval.srbApproved !== true) {
    errors.push(
      'riesgo alto: requiere aprobación del Security Review Board (SRB)'
    );
  }
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  const approvedAtMs = Date.parse(approvedAtRaw ?? '');
  let expiresAt = null;
  if (!isValidIso(approvedAtRaw)) {
    errors.push('approval sin approvedAt válido');
  } else {
    expiresAt = new Date(approvedAtMs + maxDays * DAY_MS).toISOString();
    if (nowMs - approvedAtMs > maxDays * DAY_MS) {
      errors.push(
        `aprobación vencida (> ${maxDays} días; caducidad ${expiresAt})`
      );
    }
  }
  const verdict = errors.length === 0 ? 'PASS' : 'FAIL';
  return {
    version: 1,
    kind: GOVERNANCE_KIND,
    phase: 'B',
    generatedAt:
      now instanceof Date ? now.toISOString() : new Date(now).toISOString(),
    verdict,
    status: verdict,
    approvalRequested: true,
    approver: approver || null,
    actor: actor || null,
    author: approvalAuthor || null,
    risk: phaseA.risk,
    srbRequired: highRisk,
    srbApproved: approval.srbApproved === true,
    changeRecord: changeRecord || null,
    approvedAt: isValidIso(approvedAtRaw) ? approvedAtRaw : null,
    expiresAt,
    maxAgeDays: maxDays,
    errors,
  };
}

/** Fase C: sellado del release evidence bundle (adjunto a release en borrador). */
export function evaluatePhaseC({
  phaseA,
  phaseB,
  draftRelease = false,
  releaseRef = '',
  rejectionReason = '',
  files = [],
  version = '',
  now = new Date(),
  extra = {},
} = {}) {
  const generatedAt =
    now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  const rejected =
    !phaseA ||
    phaseA.verdict !== 'PASS' ||
    !phaseB ||
    phaseB.verdict !== 'PASS';
  const errors = [];
  let reason = normalizeText(rejectionReason);
  if (rejected && !reason) {
    reason =
      phaseA?.verdict !== 'PASS'
        ? (phaseA?.errors ?? []).join('; ') ||
          'fase A falló (verificaciones automáticas)'
        : (phaseB?.errors ?? []).join('; ') ||
          'fase B falló (aprobación humana)';
  }
  if (!rejected) {
    if (String(draftRelease) !== 'true' && draftRelease !== true) {
      errors.push(
        'release en BORRADOR requerida (draftRelease=true) para adjuntar el bundle'
      );
    }
    if (!normalizeText(releaseRef)) {
      errors.push('release ref ausente (release en borrador)');
    }
  }
  const verdict = rejected || errors.length > 0 ? 'FAIL' : 'PASS';

  const fileHashes = {};
  for (const file of files) {
    if (typeof file !== 'string' || file.trim() === '') continue;
    const abs = path.resolve(file.trim());
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      fileHashes[path.basename(abs)] = sha256File(abs);
    }
  }

  const bundle = {
    version: 1,
    kind: BUNDLE_KIND,
    generatedAt,
    verdict,
    status: verdict,
    rejected,
    rejectionReason: rejected ? reason : null,
    commit: phaseA?.candidate?.commit ?? null,
    digest: phaseA?.candidate?.digest ?? null,
    candidateVersion:
      normalizeText(version) || phaseA?.candidate?.version || null,
    releaseRef: normalizeText(releaseRef) || null,
    draftRelease: String(draftRelease) === 'true' || draftRelease === true,
    risk: phaseA?.risk ?? null,
    emergency: phaseA?.emergency === true,
    references: {
      phaseAVerdict: phaseA?.verdict ?? null,
      phaseBVerdict: phaseB?.verdict ?? null,
      changeRecord: phaseB?.changeRecord ?? null,
    },
    approvals: phaseB
      ? {
          approver: phaseB.approver ?? null,
          actor: phaseB.actor ?? null,
          author: phaseB.author ?? null,
          approvedAt: phaseB.approvedAt ?? null,
          expiresAt: phaseB.expiresAt ?? null,
          srbRequired: phaseB.srbRequired === true,
          srbApproved: phaseB.srbApproved === true,
        }
      : null,
    waivers: {
      expired: phaseA?.sections?.waivers?.expired ?? [],
      count: phaseA?.sections?.waivers?.count ?? 0,
    },
    sodExceptions: phaseA?.sections?.sod?.sodException
      ? [phaseA.sections.sod.sodException]
      : [],
    files: fileHashes,
    errors,
    ...extra,
  };

  return {
    version: 1,
    kind: GOVERNANCE_KIND,
    phase: 'C',
    generatedAt,
    verdict,
    status: verdict,
    rejected,
    errors: rejected ? [reason] : errors,
    bundle,
  };
}

export function parseArgs(argv) {
  const args = {
    input: [],
    'run-record': [],
    'waf-manifests': [],
    files: [],
  };
  const repeated = new Set(['input', 'run-record', 'waf-manifests', 'files']);
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      if (repeated.has(key)) args[key].push(value);
      else args[key] = value;
      i += 1;
    } else {
      if (repeated.has(key)) args[key].push('true');
      else args[key] = 'true';
    }
  }
  return args;
}

function readJsonSafe(file) {
  if (!file) return null;
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) return null;
  try {
    return JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch {
    return null;
  }
}

function readTextSafe(file) {
  if (!file) return '';
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) return '';
  try {
    return fs.readFileSync(abs, 'utf8');
  } catch {
    return '';
  }
}

function writeJson(dir, name, data) {
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, name);
  fs.writeFileSync(target, `${JSON.stringify(data, null, 2)}\n`);
  return target;
}

function runCli(argv) {
  const args = parseArgs(argv);
  const phase = lower(args.phase || 'a');
  const outDir = path.resolve(args['out-dir'] || 'stage9-governance');
  const now = args.now || new Date().toISOString();
  const today = args.today || now.slice(0, 10);

  if (!['a', 'b', 'c'].includes(phase)) {
    console.error(`✖ --phase inválido: ${args.phase}`);
    return 2;
  }

  if (phase === 'a') {
    const manifest = readJsonSafe(args.manifest);
    const inputDirs = args.input.length > 0 ? args.input : [];
    const runRecords = args['run-record']
      .map((file) => readJsonSafe(file))
      .filter(Boolean);
    const waiverRegister = readJsonSafe(args['waiver-register']);
    const report = evaluatePhaseA({
      candidateCommit: args['candidate-commit'] || '',
      candidateDigest: args['candidate-digest'] || '',
      manifest,
      inputDirs,
      runRecords,
      qualityRecord: readJsonSafe(args['quality-record']),
      readiness: readJsonSafe(args.readiness),
      waiverRegister,
      today,
      version: args.version || '',
      releaseNotes: readTextSafe(args['release-notes']),
      changelog: readTextSafe(args.changelog),
      plan: readJsonSafe(args.plan),
      taskDefinition: readJsonSafe(args['task-definition']),
      wafManifestInputs:
        args['waf-manifests'].length > 0 ? args['waf-manifests'] : null,
      deploymentRecord: readJsonSafe(args['deployment-record']),
      migrations: readJsonSafe(args.migrations),
      codeFreeze: readJsonSafe(args['code-freeze']),
      errorBudgetState: readJsonSafe(args['error-budget-state']),
      changePriority: args.priority || '',
      changeType: args['change-type'] || '',
      now,
      changedPaths: flattenChangedPaths(args['changed-paths'] || ''),
      labels: flattenLabels(args.labels || ''),
      author: args.author || process.env.GITHUB_ACTOR || '',
      approver: args.approver || '',
      emergency: args.emergency === 'true',
    });
    const outPath = writeJson(outDir, 'phase-a.json', report);
    console.log(
      `Governance A: ${report.verdict}${report.stageB.requested ? ' → B solicitada' : ' → B NO solicitada'} (risk=${report.risk.risk})`
    );
    for (const [name, value] of Object.entries(report.sections)) {
      console.log(`  ${name}: ${value.status}`);
    }
    for (const error of report.errors) console.error(`  ✖ ${error}`);
    console.log(`  report=${outPath}`);
    return report.verdict === 'PASS' ? 0 : 1;
  }

  if (phase === 'b') {
    const phaseA = readJsonSafe(args['phase-a']);
    const approval = readJsonSafe(args['approval-record']);
    const report = evaluatePhaseB({
      phaseA,
      approval,
      now,
      approvalMaxAgeDays:
        args['approval-max-age-days'] !== undefined
          ? Number(args['approval-max-age-days'])
          : APPROVAL_MAX_AGE_DAYS,
      author: args.author || '',
    });
    const outPath = writeJson(outDir, 'phase-b.json', report);
    console.log(
      `Governance B: ${report.verdict}${report.approvalRequested ? ' (aprobación solicitada)' : ' (no solicitada)'}`
    );
    for (const error of report.errors) console.error(`  ✖ ${error}`);
    console.log(`  report=${outPath}`);
    return report.verdict === 'PASS' ? 0 : 1;
  }

  const phaseA = readJsonSafe(args['phase-a']);
  const phaseB = readJsonSafe(args['phase-b']);
  const files = [args['phase-a'], args['phase-b'], ...args.files].filter(
    Boolean
  );
  const report = evaluatePhaseC({
    phaseA,
    phaseB,
    draftRelease: args['draft-release'] === 'true',
    releaseRef: args['release-ref'] || '',
    rejectionReason: args['rejection-reason'] || '',
    files,
    version: args.version || '',
    now,
  });
  const outPath = writeJson(
    outDir,
    'release-evidence-bundle.json',
    report.bundle
  );
  console.log(
    `Governance C (sellado): ${report.verdict}${report.rejected ? ' (rechazo conservado)' : ''}`
  );
  for (const error of report.errors) console.error(`  ✖ ${error}`);
  console.log(`  bundle=${outPath}`);
  return report.verdict === 'PASS' ? 0 : 1;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
