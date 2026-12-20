#!/usr/bin/env node

// ============================================================================
// deploy-preconditions.mjs — Precondiciones de deploy a produccion (Stage 10)
// (change `cd-stage10-deploy-preconditions`).
// ============================================================================
// Verifica (fail-closed) antes de aplicar:
//   1. Digest igualdad (D1): digest candidato == digest del record PASS de
//      Stage 9 == digest desplegado en staging (sin rebuild). Diferencia →
//      FAIL.
//   2. Attestation verify (D2): provenance + SBOM SPDX + SBOM CycloneDX
//      verificadas para el digest; issuer y signer workflow deben coincidir
//      con el del build. Reutiliza `evaluateAttestationVerify`.
//   3. Record vigente (D3): report PASS de Stage 9 con commit SHA + digest
//      del candidato y edad maxima (`--max-age-days`, default 30).
//   4. Probe OIDC (D4): sub real validado por el job de prueba; aud debe ser
//      sts.amazonaws.com; si el repo se creo despues de 2026-07-15, el sub
//      debe incluir IDs inmutables de owner/repo.
//   5. Credenciales plan/apply separadas (D5): roles distintos; el rol apply
//      solo se asume despues del gate de Stage 9.
//   6. Concurrencia (D6): group deploy-production, cancel-in-progress: false,
//      queue single | max (encolado, nunca cancela el activo).
//
// Uso:
//   node scripts/ci/deploy-preconditions.mjs \
//     --record <acceptance-verification.json> \
//     --attestation-results <attestations.json> \
//     --candidate-commit <sha> \
//     [--candidate-digest <sha256:...>] [--staging-digest <sha256:...>] \
//     [--plan-role-arn <arn>] [--apply-role-arn <arn>] \
//     [--oidc-sub <sub>] [--oidc-aud sts.amazonaws.com] \
//     [--oidc-probe-verified true] [--repo-created-after-cutoff true] \
//     [--max-age-days 30] [--workflow .github/workflows/deploy.yml] \
//     [--expected-issuer ...] [--expected-workflow ...] \
//     [--now <iso>] [--out stage10-reports/deploy-preconditions.json]
// Exit 0 PASS, 1 FAIL, 2 error de uso.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import {
  evaluateAttestationVerify,
  normalizeVerifications,
} from './attestation-verify.mjs';

export const REPORT_KIND = 'cd-stage10-deploy-preconditions';
export const DEFAULT_MAX_AGE_DAYS = 30;
export const EXPECTED_ISSUER = 'https://token.actions.githubusercontent.com';
export const EXPECTED_AUD = 'sts.amazonaws.com';
export const EXPECTED_CONCURRENCY_GROUP = 'deploy-production';
export const ALLOWED_QUEUES = ['single', 'max'];
export const DAY_MS = 24 * 60 * 60 * 1000;

const LEGACY_SUB_RE =
  /^repo:[^@/:\s]+\/[^@/:\s]+:(?:environment:production|ref:refs\/heads\/main)$/;
const IMMUTABLE_SUB_RE =
  /^repo:[^@/:\s]+@\d+\/[^@/:\s]+@\d+:(?:environment:production|ref:refs\/heads\/main)$/;

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toBool(value) {
  if (value === true) return true;
  if (typeof value === 'string') return value.trim().toLowerCase() === 'true';
  return false;
}

function toNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim())) {
    return Number.parseFloat(value.trim());
  }
  return null;
}

/**
 * 1. Igualdad de digest byte-a-byte (candidato == record == staging).
 */
export function evaluateDigestEquality({
  candidateDigest = '',
  stagingDigest = '',
  record = null,
} = {}) {
  const errors = [];
  const candidate = normalizeText(candidateDigest);
  const staging = normalizeText(stagingDigest);
  const recorded = normalizeText(record?.reference?.digest);
  if (!candidate) errors.push('digest candidato ausente (fail-closed)');
  if (!staging) {
    errors.push('digest desplegado en staging ausente (fail-closed)');
  }
  if (!recorded) {
    errors.push('digest del record PASS de Stage 9 ausente (fail-closed)');
  }
  if (recorded && candidate && recorded !== candidate) {
    errors.push(
      `digest distinto: record Stage 9 ${recorded} != candidato ${candidate} (fail-closed)`
    );
  }
  if (staging && candidate && staging !== candidate) {
    errors.push(
      `digest distinto: staging ${staging} != candidato ${candidate} (fail-closed)`
    );
  }
  if (recorded && staging && recorded !== staging) {
    errors.push(
      `digest distinto: record Stage 9 ${recorded} != staging ${staging} (fail-closed)`
    );
  }
  return {
    ok: errors.length === 0,
    errors,
    candidateDigest: candidate || null,
    stagingDigest: staging || null,
    recordDigest: recorded || null,
  };
}

/**
 * 2. Attestation verify: provenance + SBOMs verdes y issuer/workflow correctos.
 */
export function evaluateAttestations({
  payload = null,
  candidateDigest = '',
  expectedIssuer = EXPECTED_ISSUER,
  expectedWorkflow = '',
} = {}) {
  const errors = [];
  let verifications = [];
  try {
    verifications = normalizeVerifications(payload);
  } catch {
    return {
      ok: false,
      errors: [
        'verificaciones de attestation ausentes o invalidas (fail-closed)',
      ],
      verifications: 0,
    };
  }
  if (isPlainObject(payload) && payload.digest !== undefined) {
    const digest = normalizeText(payload.digest);
    const candidate = normalizeText(candidateDigest);
    if (!digest) {
      errors.push('payload de attestation sin digest (fail-closed)');
    } else if (candidate && digest !== candidate) {
      errors.push(
        `attestation digest ${digest} != candidato ${candidate} (fail-closed)`
      );
    }
  }
  const verify = evaluateAttestationVerify({ verifications });
  for (const name of verify.missing) {
    errors.push(`attestation no encontrada: ${name} (fail-closed)`);
  }
  for (const failed of verify.failed) {
    errors.push(`attestation no verde: ${failed} (fail-closed)`);
  }
  const issuer = normalizeText(expectedIssuer) || EXPECTED_ISSUER;
  const workflow = normalizeText(expectedWorkflow);
  for (const entry of verifications) {
    if (!isPlainObject(entry)) continue;
    const entryIssuer = normalizeText(entry.issuer);
    if (entryIssuer !== issuer) {
      errors.push(
        `attestation issuer distinto: "${entryIssuer || '(ausente)'}" != "${issuer}" (fail-closed)`
      );
    }
    if (workflow) {
      const entryWorkflow = normalizeText(entry.signerWorkflow);
      if (entryWorkflow !== workflow) {
        errors.push(
          `attestation signer workflow distinto: "${entryWorkflow || '(ausente)'}" != "${workflow}" (fail-closed)`
        );
      }
    }
  }
  return {
    ok: errors.length === 0,
    errors,
    verifications: verifications.length,
  };
}

/**
 * 3. Record PASS de Stage 9 vigente (commit + digest + edad maxima).
 */
export function evaluateRecordVigente({
  record = null,
  candidateCommit = '',
  candidateDigest = '',
  maxAgeDays = DEFAULT_MAX_AGE_DAYS,
  now = new Date(),
} = {}) {
  const errors = [];
  if (!isPlainObject(record)) {
    return {
      ok: false,
      errors: ['record PASS de Stage 9 ausente o invalido (fail-closed)'],
      ageDays: null,
    };
  }
  if (record.kind !== 'stage9-acceptance-verification') {
    errors.push(
      `record kind inesperado: "${record.kind ?? '(ausente)'}" (se espera stage9-acceptance-verification)`
    );
  }
  const verdict = normalizeText(record.verdict || record.status);
  if (verdict !== 'PASS') {
    errors.push(
      `record de Stage 9 no es PASS (verdict "${verdict || '(vacío)'}", fail-closed)`
    );
  }
  const commit = normalizeText(record?.reference?.commit);
  const digest = normalizeText(record?.reference?.digest);
  const expectedCommit = normalizeText(candidateCommit);
  const expectedDigest = normalizeText(candidateDigest);
  if (!expectedCommit) {
    errors.push('commit candidato ausente (fail-closed)');
  } else if (commit && commit !== expectedCommit) {
    errors.push(
      `record para otro commit: ${commit} != ${expectedCommit} (fail-closed)`
    );
  } else if (!commit) {
    errors.push('record sin commit (fail-closed)');
  }
  if (digest && expectedDigest && digest !== expectedDigest) {
    errors.push(
      `record para otro digest: ${digest} != ${expectedDigest} (fail-closed)`
    );
  }
  const generatedAt = normalizeText(record?.reference?.generatedAt);
  const maxAge = toNumber(maxAgeDays);
  if (maxAge === null || maxAge < 0) {
    errors.push(`max-age-days invalido: "${maxAgeDays}" (fail-closed)`);
  }
  let ageDays = null;
  if (!generatedAt || Number.isNaN(Date.parse(generatedAt))) {
    errors.push(
      'record sin generatedAt valido (vigencia no verificable, fail-closed)'
    );
  } else {
    const nowMs = (now instanceof Date ? now : new Date(now)).getTime();
    ageDays = (nowMs - Date.parse(generatedAt)) / DAY_MS;
    if (ageDays < 0) {
      errors.push('record generatedAt en el futuro (fail-closed)');
    } else if (maxAge !== null && ageDays > maxAge) {
      errors.push(
        `record vencido por edad: ${ageDays.toFixed(2)} dias > maximo ${maxAge} dias (fail-closed)`
      );
    }
  }
  return { ok: errors.length === 0, errors, ageDays };
}

/**
 * 4. Probe OIDC: sub real validado, aud sts.amazonaws.com, IDs inmutables
 *    cuando el repo se creo despues de 2026-07-15.
 */
export function evaluateOidcProbe({
  sub = '',
  aud = EXPECTED_AUD,
  probeVerified = false,
  repoCreatedAfterCutoff = false,
} = {}) {
  const errors = [];
  const normalizedSub = normalizeText(sub);
  const normalizedAud = normalizeText(aud);
  if (!toBool(probeVerified)) {
    errors.push(
      'trust sub OIDC no validado por el job de prueba (probe): el rol apply no se asume (fail-closed)'
    );
  }
  if (normalizedAud !== EXPECTED_AUD) {
    errors.push(
      `aud OIDC invalido: "${normalizedAud || '(vacío)'}" (se espera ${EXPECTED_AUD}, fail-closed)`
    );
  }
  const immutable = IMMUTABLE_SUB_RE.test(normalizedSub);
  const legacy = LEGACY_SUB_RE.test(normalizedSub);
  if (!immutable && !legacy) {
    errors.push(
      `sub OIDC invalido: "${normalizedSub || '(vacío)'}" (fail-closed)`
    );
  } else if (toBool(repoCreatedAfterCutoff) && !immutable) {
    errors.push(
      'sub OIDC sin IDs inmutables de owner/repo (repo creado despues de 2026-07-15, fail-closed)'
    );
  }
  return {
    ok: errors.length === 0,
    errors,
    immutable,
    sub: normalizedSub || null,
    aud: normalizedAud || null,
  };
}

/**
 * 5. Separacion de credenciales: plan (read-only) != apply (mutacion) y
 *    rol apply solo tras el gate de Stage 9.
 */
export function evaluateCredsSeparation({
  planRoleArn = '',
  applyRoleArn = '',
  stage9Passed = true,
} = {}) {
  const errors = [];
  const plan = normalizeText(planRoleArn);
  const apply = normalizeText(applyRoleArn);
  if (!plan) errors.push('rol de plan ausente (fail-closed)');
  if (!apply) errors.push('rol de apply ausente (fail-closed)');
  if (plan && apply && plan === apply) {
    errors.push(
      'un solo rol para plan y apply: se exigen roles distintos (fail-closed)'
    );
  }
  if (!toBool(stage9Passed)) {
    errors.push(
      'rol apply no puede asumirse sin el gate de Stage 9 PASS (fail-closed)'
    );
  }
  return {
    ok: errors.length === 0,
    errors,
    planRoleArn: plan || null,
    applyRoleArn: apply || null,
  };
}

/**
 * 6. Concurrencia: group deploy-production, cancel-in-progress: false,
 *    queue single | max.
 */
export function evaluateConcurrency({ deployProduction = null } = {}) {
  const errors = [];
  if (!isPlainObject(deployProduction)) {
    return {
      ok: false,
      errors: ['job deploy-production ausente en el workflow (fail-closed)'],
      group: null,
      cancelInProgress: null,
      queue: null,
    };
  }
  const concurrency = deployProduction.concurrency;
  if (!isPlainObject(concurrency)) {
    return {
      ok: false,
      errors: [
        'concurrency ausente o invalida en deploy-production (fail-closed)',
      ],
      group: null,
      cancelInProgress: null,
      queue: null,
    };
  }
  const group = normalizeText(concurrency.group);
  if (group !== EXPECTED_CONCURRENCY_GROUP) {
    errors.push(
      `concurrency group debe ser "${EXPECTED_CONCURRENCY_GROUP}" (encontrado: "${group || '(vacío)'}", fail-closed)`
    );
  }
  const cancelInProgress = concurrency['cancel-in-progress'];
  if (cancelInProgress !== false) {
    errors.push(
      `cancel-in-progress debe ser false (encontrado: ${JSON.stringify(cancelInProgress)}, fail-closed)`
    );
  }
  const queue = normalizeText(concurrency.queue) || 'single';
  if (!ALLOWED_QUEUES.includes(queue)) {
    errors.push(
      `queue invalida: "${queue}" (se espera ${ALLOWED_QUEUES.join(' | ')}, fail-closed)`
    );
  }
  return {
    ok: errors.length === 0,
    queued: errors.length === 0,
    errors,
    group: group || null,
    cancelInProgress: cancelInProgress ?? null,
    queue,
  };
}

export function loadDeployProduction(workflowPath) {
  try {
    const parsed = parse(fs.readFileSync(path.resolve(workflowPath), 'utf8'));
    return { job: parsed?.jobs?.['deploy-production'] ?? null, error: null };
  } catch (error) {
    return {
      job: null,
      error: `workflow invalido ${workflowPath}: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/**
 * Evalua todas las precondiciones.
 */
export function evaluateGate({
  record = null,
  attestations = null,
  candidateCommit = '',
  candidateDigest = '',
  stagingDigest = '',
  maxAgeDays = DEFAULT_MAX_AGE_DAYS,
  now = new Date(),
  expectedIssuer = EXPECTED_ISSUER,
  expectedWorkflow = '',
  oidc = {},
  creds = {},
  concurrency = null,
  inputErrors = [],
} = {}) {
  const date = now instanceof Date ? now : new Date(now);
  const generatedAt = Number.isNaN(date.getTime())
    ? new Date().toISOString()
    : date.toISOString();
  const recordDigest = normalizeText(record?.reference?.digest);
  const effectiveCandidate = normalizeText(candidateDigest) || recordDigest;
  const effectiveStaging = normalizeText(stagingDigest) || recordDigest;
  const errors = [...inputErrors];
  const digest = evaluateDigestEquality({
    candidateDigest: effectiveCandidate,
    stagingDigest: effectiveStaging,
    record,
  });
  const recordCheck = evaluateRecordVigente({
    record,
    candidateCommit,
    candidateDigest: effectiveCandidate,
    maxAgeDays,
    now: date,
  });
  const attestationCheck = evaluateAttestations({
    payload: attestations,
    candidateDigest: effectiveCandidate,
    expectedIssuer,
    expectedWorkflow,
  });
  const oidcCheck = evaluateOidcProbe(oidc);
  const credsCheck = evaluateCredsSeparation(creds);
  const concurrencyCheck = evaluateConcurrency({
    deployProduction: concurrency,
  });
  errors.push(
    ...digest.errors,
    ...recordCheck.errors,
    ...attestationCheck.errors,
    ...oidcCheck.errors,
    ...credsCheck.errors,
    ...concurrencyCheck.errors
  );
  const verdict = errors.length === 0 ? 'PASS' : 'FAIL';
  return {
    version: 1,
    kind: REPORT_KIND,
    generatedAt,
    verdict,
    status: verdict,
    checks: {
      digest: {
        ok: digest.ok,
        candidateDigest: digest.candidateDigest,
        stagingDigest: digest.stagingDigest,
        recordDigest: digest.recordDigest,
        errors: digest.errors,
      },
      record: {
        ok: recordCheck.ok,
        ageDays: recordCheck.ageDays,
        maxAgeDays: toNumber(maxAgeDays),
        errors: recordCheck.errors,
      },
      attestation: {
        ok: attestationCheck.ok,
        verifications: attestationCheck.verifications,
        errors: attestationCheck.errors,
      },
      oidc: {
        ok: oidcCheck.ok,
        sub: oidcCheck.sub,
        aud: oidcCheck.aud,
        immutable: oidcCheck.immutable,
        errors: oidcCheck.errors,
      },
      creds: {
        ok: credsCheck.ok,
        planRoleArn: credsCheck.planRoleArn,
        applyRoleArn: credsCheck.applyRoleArn,
        errors: credsCheck.errors,
      },
      concurrency: {
        ok: concurrencyCheck.ok,
        group: concurrencyCheck.group,
        cancelInProgress: concurrencyCheck.cancelInProgress,
        queue: concurrencyCheck.queue,
        queued: concurrencyCheck.ok,
        errors: concurrencyCheck.errors,
      },
    },
    errors,
  };
}

function parseArgs(argv) {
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

function readJsonFile(filePath) {
  try {
    return {
      value: JSON.parse(fs.readFileSync(path.resolve(filePath), 'utf8')),
      error: null,
    };
  } catch (error) {
    return {
      value: null,
      error: `no se pudo leer ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

function runCli(argv) {
  const args = parseArgs(argv);
  if (!args.record || !args['attestation-results']) {
    console.error(
      '✖ --record y --attestation-results son obligatorios (fail-closed)'
    );
    return 2;
  }
  const outPath = path.resolve(
    args.out || 'stage10-reports/deploy-preconditions.json'
  );
  const inputErrors = [];
  const recordRead = readJsonFile(args.record);
  if (recordRead.error) inputErrors.push(recordRead.error);
  const attestRead = readJsonFile(args['attestation-results']);
  if (attestRead.error) inputErrors.push(attestRead.error);
  const workflowPath = args.workflow || '.github/workflows/deploy.yml';
  const workflow = loadDeployProduction(workflowPath);
  if (workflow.error) inputErrors.push(workflow.error);
  const maxAgeRaw =
    args['max-age-days'] ??
    process.env.STAGE10_RECORD_MAX_AGE_DAYS ??
    DEFAULT_MAX_AGE_DAYS;
  const report = evaluateGate({
    record: recordRead.value,
    attestations: attestRead.value,
    candidateCommit:
      args['candidate-commit'] ??
      process.env.STAGE10_CANDIDATE_COMMIT ??
      process.env.GITHUB_SHA ??
      '',
    candidateDigest:
      args['candidate-digest'] ?? process.env.STAGE10_CANDIDATE_DIGEST ?? '',
    stagingDigest:
      args['staging-digest'] ?? process.env.STAGE10_STAGING_DIGEST ?? '',
    maxAgeDays: maxAgeRaw,
    now: args.now || new Date(),
    expectedIssuer:
      args['expected-issuer'] ?? process.env.STAGE10_ATTESTATION_ISSUER ?? '',
    expectedWorkflow:
      args['expected-workflow'] ??
      process.env.STAGE10_ATTESTATION_WORKFLOW ??
      '',
    oidc: {
      sub: args['oidc-sub'] ?? process.env.STAGE10_OIDC_SUB ?? '',
      aud: args['oidc-aud'] ?? process.env.STAGE10_OIDC_AUD ?? EXPECTED_AUD,
      probeVerified:
        args['oidc-probe-verified'] ??
        process.env.STAGE10_OIDC_PROBE_VERIFIED ??
        'false',
      repoCreatedAfterCutoff:
        args['repo-created-after-cutoff'] ??
        process.env.STAGE10_REPO_CREATED_AFTER_CUTOFF ??
        'false',
    },
    creds: {
      planRoleArn:
        args['plan-role-arn'] ?? process.env.STAGE10_PLAN_ROLE_ARN ?? '',
      applyRoleArn:
        args['apply-role-arn'] ?? process.env.STAGE10_APPLY_ROLE_ARN ?? '',
      stage9Passed: true,
    },
    concurrency: workflow.job,
    inputErrors,
  });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  if (report.verdict === 'PASS') {
    console.log(
      `✅ Stage 10 deploy preconditions PASS (digest=${report.checks.digest.candidateDigest}) → ${outPath}`
    );
    return 0;
  }
  console.error('❌ Stage 10 deploy preconditions FAIL (fail-closed):');
  for (const error of report.errors) console.error(`   ${error}`);
  console.error(`   report=${outPath}`);
  return 1;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
