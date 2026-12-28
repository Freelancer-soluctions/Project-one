#!/usr/bin/env node

// ============================================================================
// stage10-deployment-event-record.mjs — Deployment event record Stage 10
// (change `cd-stage10-deployment-event-record`).
// ============================================================================
// Reglas:
//   1. El record se escribe SIEMPRE (job if: always()), incluido fallo,
//      aborto y rollback (D1). Es el audit trail de produccion; no repite el
//      Evidence manifest de Stage 7.
//   2. Deployments API con required_contexts: [] y auto_merge: false (D2).
//   3. Estados: in_progress al inicio -> success / failure; los deploys
//      previos con exito del mismo entorno pasan a inactive cuando el nuevo
//      tiene exito (D3).
//   4. Campos obligatorios (D4): inicio/fin, commit SHA, SHA del deploy
//      anterior, digest, actor, estrategia, ref al record de Stage 9, resumen
//      del canary (AnalysisRun), ref del plan IaC (o N/A), ref de migracion
//      EXPAND, resultado del smoke, resultado final, marca
//      rollback/roll-forward/hotfix, ID de cambio (PR/issue).
//   5. Procedencia condicional (D5): attestation (`gh attestation verify`)
//      SOLO si repo publico o Enterprise Cloud; si no, digest + SHA-256 del
//      manifiesto.
//   6. Retencion (D6): GitHub conserva estados previos 90 dias; copia
//      durable a Stage 9 (archive) / Stage 11 (export).
//
// Uso:
//   node scripts/ci/stage10-deployment-event-record.mjs \
//     --repo <owner/repo> --outcome success|failure|cancelled \
//     --commit-sha <sha> --previous-deploy-sha <sha|none> \
//     --digest <sha256:...> --actor <login> --strategy canary \
//     --stage9-record-ref <ref> --canary-analysis-run <ref> \
//     --iac-plan-ref <ref|N/A> --migration-expand-ref <ref> \
//     --smoke-result PASS|FAIL --mark none|rollback|roll-forward|hotfix \
//     --change-id <PR#/issue/run> \
//     [--started-at <iso>] [--finished-at <iso>] \
//     [--visibility public|private|internal] [--plan free|team|enterprise-cloud] \
//     [--manifest <archivo>] [--previous-deployment-id <id:state>]... \
//     [--environment production] [--dry-run] [--now <iso>] \
//     [--out stage10-reports/deployment-event-record.json] \
//     [--archive-out stage10-reports/deployment-event-record.durable.json]
// Exit 0 record escrito y estado success, 1 FAIL / estado failure o error de
// escritura (incl. errores de uso, fail-closed).
// ============================================================================

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const REPORT_KIND = 'stage10-deployment-event-record';
export const DURABLE_KIND = 'stage10-deployment-event-record-durable';
export const GITHUB_STATE_RETENTION_DAYS = 90;
export const REQUIRED_FIELDS = [
  'startedAt',
  'finishedAt',
  'commitSha',
  'previousDeploySha',
  'digest',
  'actor',
  'strategy',
  'stage9RecordRef',
  'canaryAnalysisRun',
  'iacPlanRef',
  'migrationExpandRef',
  'smokeResult',
  'finalResult',
  'mark',
  'changeId',
];
export const MARK_VALUES = ['none', 'rollback', 'roll-forward', 'hotfix'];
export const OUTCOME_VALUES = ['success', 'failure', 'cancelled'];
export const STATE_SEQUENCE = ['in_progress', 'success', 'failure', 'inactive'];

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function sha256Hex(content) {
  return crypto
    .createHash('sha256')
    .update(typeof content === 'string' ? content : String(content))
    .digest('hex');
}

export function sha256File(filePath) {
  const resolved = path.resolve(filePath);
  return sha256Hex(fs.readFileSync(resolved));
}

/**
 * Procedencia condicional (D5): attestation solo si repo publico o
 * Enterprise Cloud; en cualquier otro caso digest + SHA-256 del manifiesto.
 */
export function classifyProvenance({ repoVisibility, plan } = {}) {
  const visibility = normalizeText(repoVisibility).toLowerCase();
  const planNorm = normalizeText(plan).toLowerCase();
  if (visibility === 'public') {
    return { mode: 'attestation', reason: 'repo publico' };
  }
  if (
    planNorm === 'enterprise-cloud' ||
    planNorm === 'ghec' ||
    planNorm === 'enterprise cloud'
  ) {
    return { mode: 'attestation', reason: 'GitHub Enterprise Cloud' };
  }
  return {
    mode: 'digest-sha256',
    reason: `visibilidad "${visibility || 'desconocida'}" y plan "${planNorm || 'free'}" sin attestation`,
  };
}

/**
 * Verifica la procedencia. En modo digest-sha256 exige digest + manifiesto
 * (SHA-256 calculado). En modo attestation ejecuta `gh attestation verify`
 * (o usa el resultado inyectado).
 */
export function evaluateProvenance({
  repoVisibility,
  plan,
  digest,
  repo,
  manifestPath,
  manifestSha256,
  attestationResult,
  runner,
  dryRun = false,
} = {}) {
  const classified = classifyProvenance({ repoVisibility, plan });
  const errors = [];
  const digestNorm = normalizeText(digest);
  if (!digestNorm) {
    errors.push('digest ausente para procedencia (fail-closed)');
  }
  if (classified.mode === 'digest-sha256') {
    let sha = normalizeText(manifestSha256);
    if (!sha && manifestPath) {
      try {
        sha = sha256File(manifestPath);
      } catch (error) {
        errors.push(
          `manifiesto ilegible ${manifestPath}: ${error instanceof Error ? error.message : String(error)} (fail-closed)`
        );
      }
    }
    if (!sha) {
      errors.push(
        'manifiesto ausente: repo privado Free exige digest + SHA-256 del manifiesto (fail-closed)'
      );
    }
    return {
      mode: classified.mode,
      mechanism: 'digest+sha256',
      reason: classified.reason,
      digest: digestNorm || null,
      manifestSha256: sha || null,
      status: errors.length > 0 ? 'FAIL' : 'PASS',
      errors,
    };
  }
  const repoNorm = normalizeText(repo);
  if (!repoNorm) {
    errors.push(
      'repo ausente para attestation verify (fail-closed en repo publico/Enterprise Cloud)'
    );
  }
  const args = ['attestation', 'verify', digestNorm, '--repo', repoNorm];
  let result = attestationResult;
  if (result === undefined && !dryRun && errors.length === 0) {
    const execute = typeof runner === 'function' ? runner : runGhApi;
    result = execute({ kind: 'attestation-verify', args });
  }
  const ok =
    dryRun && errors.length === 0 ? true : Boolean(result && result.ok);
  if (!dryRun && !ok && errors.length === 0) {
    errors.push(
      `attestation verify fallo: ${result?.error || 'sin resultado (fail-closed)'}`
    );
  }
  return {
    mode: classified.mode,
    mechanism: 'attestation',
    reason: classified.reason,
    digest: digestNorm || null,
    repo: repoNorm || null,
    command: ['gh', ...args],
    verified: !dryRun && ok,
    status: errors.length > 0 ? 'FAIL' : 'PASS',
    errors,
  };
}

/**
 * Cuerpo del Deployments API create (D2): required_contexts: [] y
 * auto_merge: false.
 */
export function buildDeploymentCreateBody({
  ref,
  environment = 'production',
  description = '',
  logUrl = null,
} = {}) {
  const body = {
    ref: normalizeText(ref),
    environment: normalizeText(environment) || 'production',
    description: normalizeText(description),
    required_contexts: [],
    auto_merge: false,
    production_environment: normalizeText(environment) === 'production',
  };
  if (logUrl) body.log_url = logUrl;
  return body;
}

export function buildStatusBody({
  state,
  description = '',
  logUrl = null,
} = {}) {
  const body = {
    state: normalizeText(state),
    description: normalizeText(description),
  };
  if (logUrl) body.log_url = logUrl;
  return body;
}

export function buildDeploymentCreateRequest({ repo, body }) {
  return {
    kind: 'deployment-create',
    method: 'POST',
    endpoint: `repos/${normalizeText(repo)}/deployments`,
    body,
  };
}

export function buildDeploymentStatusRequest({ repo, deploymentId, body }) {
  return {
    kind: 'deployment-status',
    method: 'POST',
    endpoint: `repos/${normalizeText(repo)}/deployments/${deploymentId}/statuses`,
    body,
  };
}

export function buildDeploymentsApiArgs(request, payloadPath) {
  const args = ['api', '--method', request.method, request.endpoint];
  if (payloadPath) args.push('--input', payloadPath);
  return args;
}

/**
 * Ejecuta una peticion contra la API de GitHub con `gh api` (o
 * `gh attestation` cuando el request trae args directos).
 */
export function runGhApi(request, { exec = execFileSync } = {}) {
  try {
    if (Array.isArray(request.args)) {
      const stdout = exec('gh', request.args, {
        encoding: 'utf8',
        stdio: 'pipe',
      });
      return { ok: true, data: safeJson(stdout), error: null };
    }
    let payloadPath = null;
    try {
      if (request.body !== undefined) {
        payloadPath = path.join(
          os.tmpdir(),
          `stage10-${request.kind}-${process.pid}-${Date.now()}.json`
        );
        fs.writeFileSync(payloadPath, JSON.stringify(request.body));
      }
      const args = buildDeploymentsApiArgs(request, payloadPath);
      const stdout = exec('gh', args, { encoding: 'utf8', stdio: 'pipe' });
      return { ok: true, data: safeJson(stdout), error: null };
    } finally {
      if (payloadPath && fs.existsSync(payloadPath)) {
        fs.rmSync(payloadPath, { force: true });
      }
    }
  } catch (error) {
    return {
      ok: false,
      data: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function safeJson(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/**
 * Estado final del record: success solo si el deploy tuvo exito y la
 * procedencia paso; failure en fallo, aborto (cancelled) o procedencia FAIL.
 */
export function resolveFinalState({ outcome, provenance } = {}) {
  const norm = normalizeText(outcome).toLowerCase();
  if (!OUTCOME_VALUES.includes(norm))
    return { state: 'failure', reason: 'outcome invalido' };
  if (norm !== 'success') return { state: 'failure', reason: norm };
  if (!provenance || provenance.status !== 'PASS') {
    return { state: 'failure', reason: 'procedencia FAIL' };
  }
  return { state: 'success', reason: 'deploy success' };
}

function isValidDate(value) {
  const text = normalizeText(value);
  if (!text) return false;
  const date = new Date(text);
  return !Number.isNaN(date.getTime());
}

/** Valida los campos obligatorios del record (D4). Devuelve errores. */
export function validateRecordFields(fields = {}) {
  const errors = [];
  const record = isPlainObject(fields) ? fields : {};
  for (const field of REQUIRED_FIELDS) {
    const value = record[field];
    if (typeof value !== 'string' || value.trim() === '') {
      errors.push(`campo obligatorio ausente: ${field} (fail-closed)`);
    }
  }
  if (
    normalizeText(record.commitSha) &&
    !/^[0-9a-f]{7,40}$/i.test(normalizeText(record.commitSha))
  ) {
    errors.push(`commitSha invalido: "${record.commitSha}" (fail-closed)`);
  }
  if (
    normalizeText(record.mark) &&
    !MARK_VALUES.includes(normalizeText(record.mark))
  ) {
    errors.push(
      `mark invalido: "${record.mark}" (valores: ${MARK_VALUES.join(', ')})`
    );
  }
  if (
    normalizeText(record.finalResult) &&
    !['success', 'failure'].includes(normalizeText(record.finalResult))
  ) {
    errors.push(
      `finalResult invalido: "${record.finalResult}" (success|failure)`
    );
  }
  for (const field of ['startedAt', 'finishedAt']) {
    const value = normalizeText(record[field]);
    if (value && !isValidDate(value)) {
      errors.push(`${field} no es fecha ISO valida: "${value}"`);
    }
  }
  if (
    isValidDate(record.startedAt) &&
    isValidDate(record.finishedAt) &&
    new Date(record.finishedAt).getTime() < new Date(record.startedAt).getTime()
  ) {
    errors.push('finishedAt es anterior a startedAt (fail-closed)');
  }
  return errors;
}

/**
 * Transiciones de estado (D3): in_progress al inicio -> success|failure.
 * Los deploys previos con exito del mismo entorno pasan a inactive cuando el
 * nuevo tiene exito (incluido rollback exitoso).
 */
export function buildTransitions({
  finalState,
  previousDeployments = [],
} = {}) {
  const state = finalState === 'success' ? 'success' : 'failure';
  const statuses = [
    { phase: 'start', state: 'in_progress' },
    { phase: 'final', state },
  ];
  const previousInactive =
    state === 'success'
      ? (Array.isArray(previousDeployments) ? previousDeployments : [])
          .filter(
            (item) => item && ['success', 'in_progress'].includes(item.state)
          )
          .map((item) => ({
            deploymentId: item.id,
            previousState: item.state,
            state: 'inactive',
          }))
      : [];
  return { statuses, previousInactive };
}

/** Retencion (D6): GitHub 90 dias + copia durable Stage 9 archive / Stage 11 export. */
export function buildRetention({ stage9RecordRef, stage11ExportRef } = {}) {
  return {
    githubStateRetentionDays: GITHUB_STATE_RETENTION_DAYS,
    durableCopy: {
      stage9Archive: normalizeText(stage9RecordRef) || null,
      stage11Export:
        normalizeText(stage11ExportRef) || 'stage11-export (pendiente)',
    },
  };
}

export function buildDurableCopy({ record, retention, archivedAt } = {}) {
  const recordJson = JSON.stringify(record ?? {});
  return {
    version: 1,
    kind: DURABLE_KIND,
    archivedAt: archivedAt || new Date().toISOString(),
    recordSha256: sha256Hex(recordJson),
    record: record ?? {},
    retention: retention ?? null,
  };
}

/**
 * Gate completo: valida campos, procedencia, estado y transiciones; escribe
 * el record via Deployments API (salvo dry-run) y devuelve el reporte.
 */
export function evaluateGate({
  repo,
  environment = 'production',
  outcome,
  record = {},
  repoVisibility,
  plan,
  manifestPath,
  manifestSha256,
  attestationResult,
  previousDeployments = [],
  now = new Date(),
  dryRun = false,
  runner,
  inputErrors = [],
} = {}) {
  const generatedAt =
    now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  const errors = [...(Array.isArray(inputErrors) ? inputErrors : [])];
  const warnings = [];
  const input = isPlainObject(record) ? record : {};
  const provenance = evaluateProvenance({
    repoVisibility,
    plan,
    digest: input.digest,
    repo,
    manifestPath,
    manifestSha256,
    attestationResult,
    runner,
    dryRun,
  });
  errors.push(...provenance.errors);
  const resolved = resolveFinalState({ outcome, provenance });
  if (
    resolved.state === 'failure' &&
    normalizeText(outcome).toLowerCase() === 'cancelled'
  ) {
    warnings.push(
      'deploy abortado/cancelado: record con estado failure (if: always())'
    );
  }
  const fullRecord = {
    ...input,
    startedAt: input.startedAt || generatedAt,
    finishedAt: input.finishedAt || generatedAt,
    finalResult: resolved.state,
    mark: normalizeText(input.mark) || 'none',
    iacPlanRef: normalizeText(input.iacPlanRef) || 'N/A',
  };
  const fieldErrors = validateRecordFields(fullRecord);
  errors.push(...fieldErrors);
  const outcomeNorm = normalizeText(outcome).toLowerCase();
  const outcomeInvalid = !OUTCOME_VALUES.includes(outcomeNorm);
  const transitions = buildTransitions({
    finalState: resolved.state,
    previousDeployments,
  });
  const retention = buildRetention({
    stage9RecordRef: fullRecord.stage9RecordRef,
    stage11ExportRef: fullRecord.stage11ExportRef,
  });
  const createBody = buildDeploymentCreateBody({
    ref: fullRecord.commitSha,
    environment,
    description: `Deployment event record (${fullRecord.mark}) ${fullRecord.finalResult}`,
    logUrl: input.logUrl,
  });
  const repoNorm = normalizeText(repo);
  const execute = typeof runner === 'function' ? runner : runGhApi;
  const deployments = {
    dryRun: Boolean(dryRun),
    created: null,
    inProgress: null,
    final: null,
    inactive: [],
  };
  if (dryRun) {
    deployments.planned = {
      create: repoNorm
        ? buildDeploymentCreateRequest({ repo: repoNorm, body: createBody })
        : null,
      statuses: transitions.statuses,
      previousInactive: transitions.previousInactive,
    };
  } else if (!repoNorm || fieldErrors.length > 0 || outcomeInvalid) {
    if (!repoNorm) errors.push('repo ausente (GITHUB_REPOSITORY, fail-closed)');
    deployments.created = {
      ok: false,
      error: !repoNorm
        ? 'repo ausente'
        : fieldErrors.length > 0
          ? 'campos obligatorios invalidos'
          : 'outcome invalido',
    };
  } else {
    const created = execute({
      kind: 'deployment-create',
      ...buildDeploymentCreateRequest({ repo: repoNorm, body: createBody }),
    });
    const deploymentId = isPlainObject(created.data) ? created.data.id : null;
    deployments.created = {
      ok: Boolean(created.ok) && deploymentId !== null,
      deploymentId,
      error: created.ok ? null : created.error,
    };
    if (!deployments.created.ok) {
      errors.push(
        `Deployments API create fallo: ${created.error || 'sin id de deployment'}`
      );
    } else {
      const start = execute({
        kind: 'deployment-status',
        ...buildDeploymentStatusRequest({
          repo: repoNorm,
          deploymentId,
          body: buildStatusBody({
            state: 'in_progress',
            description: 'Deployment started',
            logUrl: input.logUrl,
          }),
        }),
      });
      deployments.inProgress = {
        ok: Boolean(start.ok),
        error: start.error ?? null,
      };
      if (!start.ok) {
        errors.push(`Deployments API status in_progress fallo: ${start.error}`);
      }
      const final = execute({
        kind: 'deployment-status',
        ...buildDeploymentStatusRequest({
          repo: repoNorm,
          deploymentId,
          body: buildStatusBody({
            state: resolved.state,
            description: `Deployment ${resolved.state} (${fullRecord.mark})`,
            logUrl: input.logUrl,
          }),
        }),
      });
      deployments.final = { ok: Boolean(final.ok), error: final.error ?? null };
      if (!final.ok) {
        errors.push(
          `Deployments API status ${resolved.state} fallo: ${final.error}`
        );
      }
      for (const item of transitions.previousInactive) {
        const res = execute({
          kind: 'deployment-status',
          ...buildDeploymentStatusRequest({
            repo: repoNorm,
            deploymentId: item.deploymentId,
            body: buildStatusBody({
              state: 'inactive',
              description: `Replaced by deployment ${deploymentId}`,
            }),
          }),
        });
        deployments.inactive.push({
          deploymentId: item.deploymentId,
          ok: Boolean(res.ok),
          error: res.error ?? null,
        });
        if (!res.ok) {
          warnings.push(
            `no se pudo marcar inactive el deployment previo ${item.deploymentId}: ${res.error}`
          );
        }
      }
    }
  }
  const verdict =
    resolved.state === 'success' && errors.length === 0 ? 'PASS' : 'FAIL';
  const report = {
    version: 1,
    kind: REPORT_KIND,
    generatedAt,
    verdict,
    status: verdict,
    outcome: normalizeText(outcome).toLowerCase() || null,
    state: resolved.state,
    environment,
    record: fullRecord,
    provenance,
    transitions,
    deployments,
    retention,
    warnings,
    errors,
  };
  report.durableCopy =
    dryRun || deployments.created?.ok !== true
      ? null
      : buildDurableCopy({
          record: fullRecord,
          retention,
          archivedAt: generatedAt,
        });
  return report;
}

function parseArgs(argv) {
  const args = { previous: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      if (key === 'previous-deployment-id') args.previous.push(value);
      else args[key] = value;
      i += 1;
    } else {
      args[key] = 'true';
    }
  }
  return args;
}

function pick(args, argKey, envNames = [], fallback = '') {
  if (args[argKey] !== undefined) return args[argKey];
  for (const name of envNames) {
    if (process.env[name] !== undefined) return process.env[name];
  }
  return fallback;
}

function parsePreviousDeployments(args) {
  const result = [];
  for (const item of args.previous) {
    const [idRaw, stateRaw] = String(item).split(':');
    const id = Number.parseInt(idRaw, 10);
    if (Number.isFinite(id)) {
      result.push({ id, state: normalizeText(stateRaw) || 'success' });
    }
  }
  const envJson = process.env.STAGE10_PREVIOUS_DEPLOYMENTS;
  if (result.length === 0 && envJson) {
    try {
      const parsed = JSON.parse(envJson);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (isPlainObject(item) && item.id !== undefined) {
            result.push({
              id: Number.isFinite(Number(item.id)) ? Number(item.id) : item.id,
              state: normalizeText(item.state) || 'success',
            });
          }
        }
      }
    } catch {
      // input invalido: se ignora (el deploy previo no se marca inactive)
    }
  }
  return result;
}

function runCli(argv) {
  const args = parseArgs(argv);
  const outPath = path.resolve(
    args.out || 'stage10-reports/deployment-event-record.json'
  );
  const archiveOutPath = path.resolve(
    args['archive-out'] ||
      'stage10-reports/deployment-event-record.durable.json'
  );
  const now = args.now || new Date();
  const startedAt =
    args['started-at'] ||
    process.env.STAGE10_DEPLOY_STARTED_AT ||
    process.env.GITHUB_RUN_STARTED_AT ||
    '';
  const finishedAt =
    args['finished-at'] ||
    (now instanceof Date ? now.toISOString() : String(now));
  const record = {
    startedAt,
    finishedAt,
    commitSha: pick(args, 'commit-sha', ['STAGE10_COMMIT_SHA', 'GITHUB_SHA']),
    previousDeploySha: pick(
      args,
      'previous-deploy-sha',
      ['STAGE10_PREVIOUS_DEPLOY_SHA'],
      'none'
    ),
    digest: pick(args, 'digest', [
      'STAGE10_DEPLOY_DIGEST',
      'STAGE10_CANDIDATE_DIGEST',
    ]),
    actor: pick(args, 'actor', ['STAGE10_ACTOR', 'GITHUB_ACTOR']),
    strategy: pick(args, 'strategy', ['STAGE10_STRATEGY']),
    stage9RecordRef: pick(args, 'stage9-record-ref', [
      'STAGE10_STAGE9_RECORD_REF',
    ]),
    canaryAnalysisRun: pick(args, 'canary-analysis-run', [
      'STAGE10_CANARY_ANALYSIS_RUN',
    ]),
    iacPlanRef: pick(args, 'iac-plan-ref', ['STAGE10_IAC_PLAN_REF'], 'N/A'),
    migrationExpandRef: pick(args, 'migration-expand-ref', [
      'STAGE10_MIGRATION_EXPAND_REF',
    ]),
    smokeResult: pick(args, 'smoke-result', ['STAGE10_SMOKE_RESULT']),
    smokeEvidenceRef: pick(args, 'smoke-evidence-ref', [
      'STAGE10_SMOKE_EVIDENCE_REF',
    ]),
    mark: pick(args, 'mark', ['STAGE10_MARK'], 'none'),
    changeId: pick(args, 'change-id', ['STAGE10_CHANGE_ID']),
    stage11ExportRef: pick(args, 'stage11-export-ref', [
      'STAGE10_STAGE11_EXPORT_REF',
    ]),
    logUrl: pick(args, 'log-url', ['STAGE10_LOG_URL']) || null,
  };
  const report = evaluateGate({
    repo: pick(args, 'repo', ['GITHUB_REPOSITORY']),
    environment: pick(
      args,
      'environment',
      ['STAGE10_ENVIRONMENT'],
      'production'
    ),
    outcome: pick(
      args,
      'outcome',
      ['STAGE10_DEPLOY_OUTCOME', 'INPUT_OUTCOME'],
      'failure'
    ),
    record,
    repoVisibility: pick(
      args,
      'visibility',
      ['STAGE10_REPO_VISIBILITY'],
      'private'
    ),
    plan: pick(args, 'plan', ['STAGE10_GH_PLAN'], 'free'),
    manifestPath: args.manifest || process.env.STAGE10_EVIDENCE_MANIFEST || '',
    manifestSha256:
      args['manifest-sha'] ||
      process.env.STAGE10_EVIDENCE_MANIFEST_SHA256 ||
      '',
    previousDeployments: parsePreviousDeployments(args),
    now,
    dryRun: args['dry-run'] === 'true',
  });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  if (report.durableCopy) {
    fs.mkdirSync(path.dirname(archiveOutPath), { recursive: true });
    fs.writeFileSync(
      archiveOutPath,
      `${JSON.stringify(report.durableCopy, null, 2)}\n`
    );
  }
  for (const warning of report.warnings) {
    console.log(`::warning title=Stage 10 deployment event record::${warning}`);
  }
  if (report.verdict === 'FAIL') {
    console.error('❌ Stage 10 deployment event record FAIL:');
    for (const error of report.errors) console.error(`   ${error}`);
    if (report.state) console.error(`   state=${report.state}`);
    console.error(`   report=${outPath}`);
    return 1;
  }
  console.log(
    `✅ Stage 10 deployment event record PASS (state=${report.state}, provenance=${report.provenance.mechanism}) → ${outPath}`
  );
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
