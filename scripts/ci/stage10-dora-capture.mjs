#!/usr/bin/env node

// ============================================================================
// stage10-dora-capture.mjs — Captura de eventos DORA Stage 10
// (change `cd-stage10-dora-capture`).
// ============================================================================
// Reglas:
//   1. SOLO emite eventos; NO calcula metricas ni exporta (eso es Stage 11,
//      change `cd-stage11-dora-export`) (D1).
//   2. Eventos emitidos (D2):
//      - `dora.deploy.frequency`: un evento por deploy (insumo de frecuencia).
//      - `dora.deploy.lead_time`: commit -> deploy, con SHA del deploy
//        anterior (insumo de lead time; timestamps crudos, sin calcular).
//      - `dora.deploy.failed_change`: deploy fallido o marca
//        rollback/roll-forward (insumo de cambio fallido).
//      - `dora.deploy.rework`: marca rollback/hotfix (insumo de retrabajo).
//   3. Job separado `cd-stage10-dora-capture` con if: always(); no se mezcla
//      con el record (atomicidad D8 del record) (D3).
//   4. Advisory desde dia 1: la emision no bloquea el release. El script
//      termina siempre exit 0; los fallos se reportan como warning (D4).
//   5. Contrato de eventos versionado (`CONTRACT_VERSION`) consumido por
//      `cd-stage11-dora-export`; incluye `deployHistoryEntry` con los campos
//      que Stage 11 normaliza (`id`, `environment`, `status`, `sha`, `ref`,
//      `deployedAt`, `firstCommitAt`, `recoveredAt`, `rework`).
//
// Uso:
//   node scripts/ci/stage10-dora-capture.mjs \
//     [--record stage10-reports/deployment-event-record.json] \
//     [--deployment-id <id>] [--environment production] \
//     [--now <iso>] [--out stage10-reports/dora-capture.json] \
//     [--events-out stage10-reports/dora-events.json]
// Exit 0 PASS/ADVISORY (siempre, D4), 2 error de uso/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPORT_KIND = 'stage10-dora-capture';
export const EVENTS_KIND = 'stage10-dora-events';
export const CONTRACT_VERSION = '1.0';
export const EVENT_TYPES = [
  'dora.deploy.frequency',
  'dora.deploy.lead_time',
  'dora.deploy.failed_change',
  'dora.deploy.rework',
];
export const REWORK_MARKS = ['rollback', 'hotfix'];
export const FAILED_MARKS = ['rollback', 'roll-forward'];

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isValidDate(value) {
  const text = normalizeText(value);
  if (!text) return false;
  return !Number.isNaN(new Date(text).getTime());
}

/**
 * Acepta el reporte de `stage10-deployment-event-record` (con `.record`) o el
 * record directo. Devuelve null si no es un objeto valido.
 */
export function extractRecord(payload) {
  if (!isPlainObject(payload)) return null;
  if (isPlainObject(payload.record)) {
    const inner = payload.record;
    const environment = normalizeText(payload.environment) || 'production';
    const deploymentId =
      payload.deployments?.created?.deploymentId ?? inner.deploymentId ?? null;
    return { ...inner, environment, deploymentId };
  }
  return payload;
}

/**
 * Emite los eventos DORA a partir del deployment event record (D2). No
 * calcula metricas ni exporta.
 */
export function emitEvents({
  record,
  deploymentId = null,
  environment = 'production',
  now = new Date(),
} = {}) {
  const emittedAt =
    now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  const errors = [];
  const warnings = [];
  const events = [];
  const source = extractRecord(record);
  if (!source) {
    return {
      events,
      errors: ['record ausente o invalido (fail-soft, advisory)'],
      warnings,
      deployHistoryEntry: null,
    };
  }
  const sha = normalizeText(source.commitSha);
  const previousSha = normalizeText(source.previousDeploySha) || 'none';
  const finalResult = normalizeText(
    source.finalResult || source.state
  ).toLowerCase();
  const mark = normalizeText(source.mark) || 'none';
  const deployedAt = normalizeText(source.finishedAt || source.deployedAt);
  const commitAt = normalizeText(source.commitAt || source.firstCommitAt);
  const env =
    normalizeText(environment) ||
    normalizeText(source.environment) ||
    'production';
  const id =
    deploymentId !== null && deploymentId !== undefined
      ? String(deploymentId)
      : source.deploymentId !== null && source.deploymentId !== undefined
        ? String(source.deploymentId)
        : normalizeText(source.changeId) || sha;
  const changeId = normalizeText(source.changeId);
  if (!sha) errors.push('commitSha ausente en el record (advisory)');
  if (!['success', 'failure'].includes(finalResult)) {
    errors.push(
      `finalResult invalido en el record: "${finalResult}" (advisory)`
    );
  }
  if (!isValidDate(deployedAt)) {
    errors.push(
      'finishedAt/deployedAt ausente o invalido en el record (advisory)'
    );
  }
  if (errors.length > 0) {
    return { events, errors, warnings, deployHistoryEntry: null };
  }
  const base = {
    contractVersion: CONTRACT_VERSION,
    source: 'stage10-deployment-event-record',
    emittedAt,
    deploymentId: id,
    environment: env,
    changeId,
    sha,
    previousSha,
    deployedAt,
  };
  // 1. Frecuencia: un evento por deploy.
  events.push({
    ...base,
    type: 'dora.deploy.frequency',
    finalResult,
    mark,
    strategy: normalizeText(source.strategy) || null,
    digest: normalizeText(source.digest) || null,
    actor: normalizeText(source.actor) || null,
    changeId,
  });
  // 2. Lead time: commit -> deploy con SHA del deploy anterior (sin calcular).
  if (!commitAt) {
    warnings.push(
      'commitAt/firstCommitAt ausente en el record: el evento lead_time se emite con commitAt=null (Stage 11 lo omitira del calculo)'
    );
  } else if (!isValidDate(commitAt)) {
    warnings.push(
      `commitAt invalido en el record: "${commitAt}" (el evento lead_time se emite con commitAt=null)`
    );
  }
  const validCommitAt = isValidDate(commitAt) ? commitAt : null;
  events.push({
    ...base,
    type: 'dora.deploy.lead_time',
    commitAt: validCommitAt,
    previousSha,
    finalResult,
  });
  // 3. Cambio fallido: deploy fallido o marca rollback/roll-forward.
  if (finalResult === 'failure' || FAILED_MARKS.includes(mark)) {
    events.push({
      ...base,
      type: 'dora.deploy.failed_change',
      finalResult,
      mark,
      failedAt: deployedAt,
      smokeResult: normalizeText(source.smokeResult) || null,
    });
  }
  // 4. Retrabajo: marca rollback/hotfix del record.
  if (REWORK_MARKS.includes(mark)) {
    events.push({
      ...base,
      type: 'dora.deploy.rework',
      mark,
      reworkOf: previousSha,
      finalResult,
    });
  }
  // Proyeccion compatible con `deploy-history.json` de Stage 11.
  const deployHistoryEntry = {
    id,
    environment: env,
    sha,
    ref: changeId || null,
    status: finalResult === 'success' ? 'success' : 'failed',
    deployedAt,
    firstCommitAt: validCommitAt,
    recoveredAt: mark === 'rollback' ? deployedAt : null,
    rework: REWORK_MARKS.includes(mark),
    reworkOf: REWORK_MARKS.includes(mark) ? previousSha : undefined,
    previousSha,
    mark,
    changeId,
  };
  return { events, errors, warnings, deployHistoryEntry };
}

/**
 * Gate de captura (advisory, D4): nunca bloquea. `verdict` es PASS si se
 * emitieron eventos sin errores; ADVISORY si hubo error de emision (se
 * reporta como warning y el job termina exit 0).
 */
export function evaluateCapture({
  record,
  deploymentId = null,
  environment = 'production',
  now = new Date(),
  inputErrors = [],
} = {}) {
  const emittedAt =
    now instanceof Date ? now.toISOString() : new Date(now).toISOString();
  const result = emitEvents({ record, deploymentId, environment, now });
  const errors = [
    ...(Array.isArray(inputErrors) ? inputErrors : []),
    ...result.errors,
  ];
  const warnings = [...result.warnings];
  if (errors.length > 0) {
    warnings.push(
      `emision DORA fallida (advisory, no bloquea el release): ${errors.join('; ')}`
    );
  }
  const verdict = errors.length > 0 ? 'ADVISORY' : 'PASS';
  return {
    version: 1,
    kind: REPORT_KIND,
    contractVersion: CONTRACT_VERSION,
    generatedAt: emittedAt,
    advisory: true,
    verdict,
    status: verdict,
    events: result.events,
    eventCount: result.events.length,
    deployHistoryEntry: result.deployHistoryEntry,
    warnings,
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

function readRecordFile(filePath) {
  if (!filePath) {
    return { record: null, error: 'record no indicado (--record ausente)' };
  }
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    return { record: null, error: `record no encontrado: ${filePath}` };
  }
  try {
    return {
      record: JSON.parse(fs.readFileSync(resolved, 'utf8')),
      error: null,
    };
  } catch (error) {
    return {
      record: null,
      error: `record invalido ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

function runCli(argv) {
  const args = parseArgs(argv);
  const outPath = path.resolve(args.out || 'stage10-reports/dora-capture.json');
  const eventsOutPath = path.resolve(
    args['events-out'] || 'stage10-reports/dora-events.json'
  );
  const recordPath =
    args.record ||
    process.env.STAGE10_DORA_RECORD ||
    'stage10-reports/deployment-event-record.json';
  const read = readRecordFile(recordPath);
  const inputErrors = read.error ? [read.error] : [];
  const report = evaluateCapture({
    record: read.record,
    deploymentId: args['deployment-id'] ?? null,
    environment:
      args.environment || process.env.STAGE10_ENVIRONMENT || 'production',
    now: args.now || new Date(),
    inputErrors,
  });
  try {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
    fs.mkdirSync(path.dirname(eventsOutPath), { recursive: true });
    const eventsFile = {
      version: 1,
      kind: EVENTS_KIND,
      contractVersion: CONTRACT_VERSION,
      generatedAt: report.generatedAt,
      advisory: true,
      events: report.events,
      deployHistoryEntry: report.deployHistoryEntry,
    };
    fs.writeFileSync(eventsOutPath, `${JSON.stringify(eventsFile, null, 2)}\n`);
  } catch (error) {
    console.error(
      `❌ DORA capture: no se pudo escribir el reporte: ${error instanceof Error ? error.message : String(error)}`
    );
    return 2;
  }
  for (const warning of report.warnings) {
    console.log(`::warning title=Stage 10 DORA capture::${warning}`);
  }
  if (report.verdict === 'ADVISORY') {
    console.log(
      `⚠️  Stage 10 DORA capture ADVISORY (no bloquea el release; ${report.eventCount} evento(s)) → ${outPath}`
    );
    return 0;
  }
  console.log(
    `✅ Stage 10 DORA capture PASS: ${report.eventCount} evento(s) emitido(s) → ${outPath}`
  );
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
