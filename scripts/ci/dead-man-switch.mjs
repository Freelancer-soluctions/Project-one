#!/usr/bin/env node

// ============================================================================
// dead-man-switch.mjs — Dead-man's switch para workflows programados (Stage 11,
// change `ci-stage11-dead-man-switch`).
// ============================================================================
// BLOCKING: control de seguridad para jobs programados. Cada workflow con
// `schedule:` emite un latido (ping) al completar; la alarma de frescura vive
// FUERA de GitHub Actions (Healthchecks.io). ADR-002: ping al completar, no al
// inicio. La ping URL es una credencial: se guarda en el secret de Actions
// `HEALTHCHECKS_PING_URL_<WORKFLOW>` y NUNCA se imprime en logs/reportes.
//
// Subcomandos:
//   plan [--config config/dead-man-switch.json] [--out path]
//     Escanea los workflows con `schedule:` en `.github/workflows`, calcula el
//     periodo desde el cron y arma el plan de checks (uno por workflow).
//     Reporta el hallazgo de cap (30 workflows vs 20 checks del plan gratuito).
//   provision [--config ...] [--apply] [--base-url URL] [--secrets-out path]
//   [--out path]
//     Dry-run por defecto: muestra los checks a crear sin red. Con `--apply`
//     exige `HEALTHCHECKS_API_KEY`, lista los checks existentes (GET) y crea
//     los faltantes (POST). Guarda las ping URLs solo en `--secrets-out` con
//     permisos 0600; el reporte nunca las incluye. Fail-closed si el endpoint
//     hosted recibiría más checks que el cap gratuito (20): usar self-host
//     (--base-url) o agrupar/limitar.
//   evaluate --input <json> [--config ...] [--now ISO] [--out path]
//     Evalúa un ping (`lastPingAt`, `cron`, `graceMinutes`): UP / LATE / DOWN.
//     `alert: true` cuando pasan periodo + gracia sin ping (corrida perdida).
//   verify [--config ...] [--now ISO] [--out path]
//     Valida config, cobertura de heartbeat en todos los workflows con cron,
//     condición `schedule` + `needs` completos, secret por workflow, gracia >
//     retraso máximo del cron, docs/trazabilidad, mark del pipeline,
//     exclusión de deploy/agregadores y fixture de ping perdido.
//
// Exit: 0 PASS/OK; 1 FAIL/guard; 2 uso/lectura/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';

import { parseCronRunsPerDay } from './synthetic-monitoring-probe.mjs';

export const REPORT_KIND = 'stage11-dead-man-switch-verify';
export const PLAN_KIND = 'stage11-dead-man-switch-plan';
export const PROVISION_KIND = 'stage11-dead-man-switch-provision';
export const EVALUATION_KIND = 'stage11-dead-man-switch-evaluation';
export const DEFAULT_CONFIG_PATH = 'config/dead-man-switch.json';
export const DEFAULT_OUT_DIR = 'stage11-reports';
export const PIPELINE_MARK = 'ci-stage11-dead-man-switch [BLOCKING] (exists)';
export const FREE_CHECK_CAP = 20;
export const DEFAULT_GRACE_MINUTES = 900;
export const MAX_CRON_DELAY_MINUTES = 840;
export const PING_SECRET_PREFIX = 'HEALTHCHECKS_PING_URL_';
export const HOSTED_API_BASE_URL = 'https://api.healthchecks.io/api/v3';
export const DEFAULT_HEARTBEAT_JOB = 'dead-man-ping';
export const DEFAULT_HEARTBEAT_STEP = 'Dead-man heartbeat (Healthchecks.io)';
export const DEFAULT_PAIRED_STEP = 'Heartbeat watchdog (Healthchecks.io)';
export const DEFAULT_CURL_FLAGS = 'curl -fsS --retry 3 --max-time 10';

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

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function readText(root, relativePath, overrides = {}) {
  if (
    relativePath &&
    Object.prototype.hasOwnProperty.call(overrides, relativePath)
  ) {
    const value = overrides[relativePath];
    return typeof value === 'string' ? value : null;
  }
  if (!relativePath) return null;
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
    throw new Error(
      `Cannot read ${label} ${filePath}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

function writeJson(outPath, report) {
  if (!outPath) return;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
}

function writeSecretsFile(filePath, secrets) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify({ secrets }, null, 2)}\n`, {
    mode: 0o600,
  });
}

/**
 * Sufijo determinista derivado del nombre de fichero del workflow.
 *
 * @param {string} file
 * @returns {string}
 */
export function workflowSuffix(file) {
  return String(file ?? '')
    .replace(/\.ya?ml$/i, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_');
}

/**
 * Secret de Actions esperado para un workflow. Por defecto
 * `HEALTHCHECKS_PING_URL_<SUFFIX>`; `synthetic-monitoring.yml` usa el secret
 * compartido `HEALTHCHECKS_PING_URL` del change pareado
 * `cd-stage11-uptime-sla-reporting`.
 *
 * @param {string} file
 * @param {object} [config]
 * @returns {string}
 */
export function expectedSecretName(file, config = {}) {
  const workflows = config.workflows ?? {};
  const paired = workflows.pairedWorkflow ?? '';
  if (paired && file === paired) {
    return config.provider?.pairedWorkflowSecret ?? 'HEALTHCHECKS_PING_URL';
  }
  const prefix = config.provider?.secretPrefix ?? PING_SECRET_PREFIX;
  return `${prefix}${workflowSuffix(file)}`;
}

/**
 * Extrae todas las expresiones cron declaradas en un workflow.
 *
 * @param {string} text
 * @returns {string[]}
 */
export function extractCronExpressions(text) {
  const list = [];
  for (const match of String(text ?? '').matchAll(
    /^\s*-\s*cron:\s*(?:'([^']+)'|"([^"]+)"|([^\s#]+))/gm
  )) {
    const value = (match[1] ?? match[2] ?? match[3] ?? '').trim();
    if (value && !list.includes(value)) list.push(value);
  }
  return list;
}

/**
 * Periodo aproximado en minutos entre ejecuciones de un cron de 5 campos.
 * Soporta diario/horario (`1440 / runsPerDay`), semanal (`dow` específico) y
 * mensual (`dom` específico). Lanza si el cron es inválido.
 *
 * @param {string} cron
 * @returns {number}
 */
export function cronPeriodMinutes(cron) {
  const value = String(cron ?? '').trim();
  const fields = value.split(/\s+/);
  if (fields.length !== 5) throw new Error(`cron inválido: ${value}`);
  const [, , dom, month, dow] = fields;
  const runsPerDay = parseCronRunsPerDay(value);
  if (!Number.isFinite(runsPerDay) || runsPerDay <= 0) {
    throw new Error(`cron sin ejecuciones: ${value}`);
  }
  if (month !== '*') return Math.round((365 * 1440) / runsPerDay);
  if (dom !== '*' && dow === '*') {
    return Math.round((30 * 1440) / runsPerDay);
  }
  if (dow !== '*' && dom === '*') {
    return Math.round((7 * 1440) / runsPerDay);
  }
  return Math.round(1440 / runsPerDay);
}

function parseJobIds(text) {
  const match = /^jobs:\s*$/m.exec(text);
  if (!match) return [];
  const jobsText = text.slice(match.index + match[0].length);
  return [...jobsText.matchAll(/^ {2}([a-z0-9][a-z0-9-]*):\s*$/gm)].map(
    (line) => line[1]
  );
}

function jobBlock(text, jobId) {
  const match = new RegExp(`^ {2}${jobId}:\\s*$`, 'm').exec(text);
  if (!match) return null;
  const rest = text.slice(match.index + match[0].length + 1);
  const next = rest.search(/^ {2}[a-z0-9][a-z0-9-]*:\s*$/m);
  if (next === -1) return text.slice(match.index);
  return text.slice(match.index, match.index + match[0].length + 1 + next);
}

function parseNeeds(block) {
  if (!block) return [];
  const list = /^\s+needs:\s*\[([\s\S]*?)\]\s*$/m.exec(block);
  if (list) {
    return list[1]
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
  }
  const scalar = /^\s+needs:\s*([a-z0-9][a-z0-9-]*)\s*$/m.exec(block);
  return scalar ? [scalar[1]] : [];
}

function sameMembers(a, b) {
  const left = [...a].sort();
  const right = [...b].sort();
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

/**
 * Escanea los workflows con `schedule:` y evalúa su heartbeat.
 *
 * @param {object} [input]
 * @param {string} [input.workflowsDir]
 * @param {string} [input.root]
 * @param {object} [input.config]
 * @returns {Array<object>}
 */
export function scanScheduledWorkflows({
  workflowsDir = '.github/workflows',
  root = process.cwd(),
  config = {},
} = {}) {
  const resolved = path.isAbsolute(workflowsDir)
    ? workflowsDir
    : path.resolve(root, workflowsDir);
  let files = [];
  try {
    files = fs
      .readdirSync(resolved)
      .filter((file) => /\.ya?ml$/.test(file))
      .sort();
  } catch {
    return [];
  }
  const jobId = config.workflows?.heartbeatJob ?? DEFAULT_HEARTBEAT_JOB;
  const pairedStep =
    config.workflows?.pairedHeartbeatStep ?? DEFAULT_PAIRED_STEP;
  const pingCondition =
    config.workflows?.pingCondition ??
    "always() && github.event_name == 'schedule'";
  const curlFlags = config.workflows?.curlFlags ?? DEFAULT_CURL_FLAGS;
  const results = [];
  for (const file of files) {
    let text;
    try {
      text = fs.readFileSync(path.join(resolved, file), 'utf8');
    } catch {
      continue;
    }
    if (!/^\s+schedule:\s*$/m.test(text)) continue;
    const crons = extractCronExpressions(text);
    const cron = crons[0] ?? null;
    let periodMinutes = null;
    let cronError = null;
    if (cron) {
      try {
        periodMinutes = cronPeriodMinutes(cron);
      } catch (error) {
        cronError = error instanceof Error ? error.message : String(error);
      }
    } else {
      cronError = 'cron no declarado';
    }
    const jobIds = parseJobIds(text);
    const block = jobBlock(text, jobId);
    const secretName = expectedSecretName(file, config);
    const secretNames = [
      ...new Set(
        [
          ...text.matchAll(/secrets\.(HEALTHCHECKS_PING_URL(?:_[A-Z0-9_]+)?)/g),
        ].map((match) => match[1])
      ),
    ];
    let heartbeat = null;
    if (block) heartbeat = 'dead-man-job';
    else if (text.includes(pairedStep)) heartbeat = 'paired-step';
    const needs = block ? parseNeeds(block) : [];
    const others = jobIds.filter((id) => id !== jobId);
    let heartbeatValid = false;
    if (heartbeat === 'dead-man-job') {
      heartbeatValid = Boolean(
        block.includes(`if: ${pingCondition}`) &&
        block.includes('runs-on: ubuntu-latest') &&
        block.includes(curlFlags) &&
        block.includes(`secrets.${secretName}`) &&
        sameMembers(needs, others)
      );
    } else if (heartbeat === 'paired-step') {
      heartbeatValid = Boolean(
        text.includes('if: always()') &&
        text.includes(curlFlags) &&
        text.includes(`secrets.${secretName}`)
      );
    }
    results.push({
      file,
      path: `${String(workflowsDir).replace(/\/$/, '')}/${file}`,
      crons,
      cron,
      periodMinutes,
      cronError,
      secretName,
      secretNames,
      heartbeat,
      heartbeatValid,
      jobIds,
      needs,
    });
  }
  return results;
}

/**
 * Valida la config SSOT del change.
 *
 * @param {object} config
 * @returns {string[]}
 */
export function validateConfig(config) {
  const errors = [];
  if (!isObject(config)) return ['config must be an object'];
  if (config.change !== 'ci-stage11-dead-man-switch') {
    errors.push('change must be ci-stage11-dead-man-switch');
  }
  if (config.verdict !== 'BLOCKING') {
    errors.push('verdict must be BLOCKING');
  }
  if (!nonEmptyString(config.owner)) errors.push('owner is required');
  const provider = config.provider;
  if (!isObject(provider)) {
    errors.push('provider is required');
  } else {
    if (provider.selected !== 'healthchecks.io') {
      errors.push('provider.selected must be healthchecks.io');
    }
    if (provider.plan !== 'Hobbyist') {
      errors.push('provider.plan must be Hobbyist');
    }
    if (provider.freeChecks !== FREE_CHECK_CAP) {
      errors.push(`provider.freeChecks must be ${FREE_CHECK_CAP}`);
    }
    if (provider.managementApiBaseUrl !== HOSTED_API_BASE_URL) {
      errors.push(
        `provider.managementApiBaseUrl must be ${HOSTED_API_BASE_URL}`
      );
    }
    if (!nonEmptyString(provider.apiKeyEnv)) {
      errors.push('provider.apiKeyEnv is required');
    }
    if (provider.pingMethod !== 'GET') {
      errors.push('provider.pingMethod must be GET');
    }
    if (provider.heartbeatMode !== 'cron') {
      errors.push('provider.heartbeatMode must be cron');
    }
    if (provider.selfHostable !== true) {
      errors.push('provider.selfHostable must be true');
    }
    if (provider.secretPrefix !== PING_SECRET_PREFIX) {
      errors.push(`provider.secretPrefix must be ${PING_SECRET_PREFIX}`);
    }
    if (
      typeof provider.graceMinutes !== 'number' ||
      typeof provider.maxCronDelayMinutes !== 'number' ||
      !(provider.graceMinutes > provider.maxCronDelayMinutes)
    ) {
      errors.push(
        'provider.graceMinutes must exceed provider.maxCronDelayMinutes'
      );
    }
    const tos = provider.tos;
    if (!isObject(tos)) {
      errors.push('provider.tos is required');
    } else {
      if (
        !nonEmptyString(tos.termsUrl) ||
        !tos.termsUrl.startsWith('https://healthchecks.io/')
      ) {
        errors.push('provider.tos.termsUrl must be a healthchecks.io URL');
      }
      if (!parseDate(tos.verifiedAt)) {
        errors.push('provider.tos.verifiedAt must be a valid date');
      }
      if (!['verified', 'verified-with-caveat'].includes(tos.result)) {
        errors.push(
          'provider.tos.result must be verified or verified-with-caveat'
        );
      }
    }
    const alternatives = provider.alternatives;
    if (
      !isObject(alternatives) ||
      alternatives['better-stack']?.freeChecks !== 10 ||
      alternatives.cronitor?.freeChecks !== 5
    ) {
      errors.push(
        'provider.alternatives must document better-stack (10) and cronitor (5)'
      );
    }
    const provisioning = provider.provisioning;
    if (
      !isObject(provisioning) ||
      !['pending-external-account', 'configured'].includes(provisioning.status)
    ) {
      errors.push(
        'provider.provisioning.status must be pending-external-account or configured'
      );
    } else if (!nonEmptyString(provisioning.capFinding)) {
      errors.push('provider.provisioning.capFinding is required');
    }
  }
  const workflows = config.workflows;
  if (
    !isObject(workflows) ||
    !nonEmptyString(workflows.dir) ||
    workflows.heartbeatJob !== DEFAULT_HEARTBEAT_JOB ||
    !nonEmptyString(workflows.heartbeatStep) ||
    !nonEmptyString(workflows.pairedWorkflow) ||
    !nonEmptyString(workflows.pairedHeartbeatStep) ||
    !nonEmptyString(workflows.pingCondition) ||
    !nonEmptyString(workflows.curlFlags)
  ) {
    errors.push(
      'workflows must define dir, heartbeatJob, heartbeatStep, pairedWorkflow, pairedHeartbeatStep, pingCondition and curlFlags'
    );
  }
  const docs = config.docs;
  if (
    !isObject(docs) ||
    !nonEmptyString(docs.doc) ||
    !nonEmptyString(docs.traceability) ||
    !nonEmptyString(docs.design)
  ) {
    errors.push('docs must define doc, traceability and design paths');
  }
  const verification = config.verification;
  if (
    !isObject(verification) ||
    verification.script !== 'scripts/ci/dead-man-switch.mjs' ||
    !nonEmptyString(verification.samplePing)
  ) {
    errors.push('verification must define script and samplePing');
  }
  const aggregator = config.aggregator;
  if (
    !isObject(aggregator) ||
    aggregator.included !== false ||
    !Array.isArray(aggregator.excludedFrom) ||
    !aggregator.excludedFrom.includes('stage11-monitoring') ||
    !aggregator.excludedFrom.includes('stage11-complete')
  ) {
    errors.push(
      'aggregator must be excluded from stage11-monitoring and stage11-complete'
    );
  }
  return errors;
}

/**
 * Plan de checks de heartbeat (uno por workflow con `schedule:`).
 *
 * @param {object} [input]
 * @param {object} [input.config]
 * @param {string} [input.root]
 * @param {string} [input.workflowsDir]
 */
export function buildProvisionPlan({
  config = {},
  root = process.cwd(),
  workflowsDir,
} = {}) {
  const dir = workflowsDir ?? config?.workflows?.dir ?? '.github/workflows';
  const entries = scanScheduledWorkflows({
    workflowsDir: dir,
    root,
    config,
  });
  const graceMinutes = config?.provider?.graceMinutes ?? DEFAULT_GRACE_MINUTES;
  const prefix = config?.workflows?.namePrefix ?? 'project-one-';
  const tags = config?.workflows?.tags ?? 'project-one,stage11,dead-man-switch';
  const checks = entries.map((entry) => {
    const base = entry.file.replace(/\.ya?ml$/i, '');
    return {
      workflow: entry.file,
      secretName: entry.secretName,
      name: `${prefix}${base}`,
      slug: `${prefix}${base}`,
      cron: entry.cron,
      periodMinutes: entry.periodMinutes,
      graceMinutes,
      graceSeconds: graceMinutes * 60,
      tags,
      heartbeatReady: entry.heartbeatValid === true,
      cronError: entry.cronError,
    };
  });
  const freeCheckCap = config?.provider?.freeChecks ?? FREE_CHECK_CAP;
  const overflow = Math.max(0, checks.length - freeCheckCap);
  return {
    kind: PLAN_KIND,
    workflowsDir: dir,
    scheduledCount: checks.length,
    freeCheckCap,
    withinFreeCap: overflow === 0,
    overflow,
    checks,
    missingHeartbeat: entries
      .filter((entry) => entry.heartbeat === null)
      .map((entry) => entry.file),
    invalidHeartbeats: entries
      .filter(
        (entry) => entry.heartbeat !== null && entry.heartbeatValid !== true
      )
      .map((entry) => entry.file),
    invalidCrons: entries
      .filter((entry) => entry.cronError)
      .map((entry) => ({ workflow: entry.file, error: entry.cronError })),
  };
}

export function normalizeBaseUrl(url) {
  return String(url ?? '')
    .trim()
    .replace(/\/+$/, '');
}

/**
 * Provisiona checks contra la API de management de Healthchecks.io.
 * Dry-run por defecto (sin red). Con `apply`: exige API key, exige cap si el
 * endpoint es el hosted del plan gratuito, lista existentes (GET) y crea los
 * faltantes (POST). Las ping URLs se devuelven aparte en `secrets` y nunca se
 * incluyen en el `report` (son credenciales).
 *
 * @param {object} input
 * @param {object[]} input.checks
 * @param {string} [input.apiKey]
 * @param {string} [input.baseUrl]
 * @param {string} [input.hostedBaseUrl]
 * @param {number} [input.freeCap]
 * @param {boolean} [input.apply]
 * @param {typeof fetch} [input.fetchImpl]
 */
export async function provisionChecks({
  checks = [],
  apiKey,
  baseUrl,
  hostedBaseUrl = HOSTED_API_BASE_URL,
  freeCap = FREE_CHECK_CAP,
  apply = false,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!Array.isArray(checks)) throw new Error('checks debe ser un array');
  const base = normalizeBaseUrl(baseUrl || hostedBaseUrl);
  if (!/^https?:\/\//.test(base)) {
    throw new Error(`baseUrl inválida: ${base}`);
  }
  const planned = checks.map((check) => ({
    name: check.name,
    workflow: check.workflow ?? null,
    secretName: check.secretName,
    cron: check.cron,
    graceSeconds: check.graceSeconds,
  }));
  if (!apply) {
    return {
      report: {
        kind: PROVISION_KIND,
        mode: 'dry-run',
        baseUrl: base,
        total: checks.length,
        planned,
        existing: [],
        created: [],
      },
      secrets: [],
    };
  }
  if (!nonEmptyString(apiKey)) {
    throw new Error(
      'HEALTHCHECKS_API_KEY requerido para provisionar checks (fail-closed)'
    );
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch no disponible en este runtime');
  }
  if (base === normalizeBaseUrl(hostedBaseUrl) && checks.length > freeCap) {
    throw new Error(
      `cap del plan gratuito excedido: ${checks.length} checks > ${freeCap} (fail-closed). Usa self-host (--base-url) o agrupa/limita los checks.`
    );
  }
  const headers = { 'X-Api-Key': apiKey, Accept: 'application/json' };
  const listResponse = await fetchImpl(`${base}/checks/`, {
    method: 'GET',
    headers,
  });
  if (!listResponse.ok) {
    throw new Error(
      `GET ${base}/checks/ falló con HTTP ${listResponse.status}`
    );
  }
  const listBody = await listResponse.json();
  const existingChecks = Array.isArray(listBody?.checks) ? listBody.checks : [];
  const existingNames = new Set(
    existingChecks.map((entry) => String(entry?.name ?? ''))
  );
  const existing = [];
  const created = [];
  const secrets = [];
  for (const check of checks) {
    if (existingNames.has(check.name)) {
      existing.push({
        name: check.name,
        secretName: check.secretName,
        workflow: check.workflow ?? null,
      });
      continue;
    }
    const response = await fetchImpl(`${base}/checks/`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: check.name,
        slug: check.slug,
        tags: check.tags,
        schedule: check.cron,
        grace: check.graceSeconds,
      }),
    });
    if (!response.ok) {
      throw new Error(
        `POST ${base}/checks/ (${check.name}) falló con HTTP ${response.status}`
      );
    }
    const body = await response.json();
    const pingUrl = body?.ping_url;
    if (!nonEmptyString(pingUrl)) {
      throw new Error(
        `respuesta sin ping_url para ${check.name} (fail-closed)`
      );
    }
    created.push({
      name: check.name,
      secretName: check.secretName,
      workflow: check.workflow ?? null,
    });
    secrets.push({ secretName: check.secretName, pingUrl });
  }
  return {
    report: {
      kind: PROVISION_KIND,
      mode: 'apply',
      baseUrl: base,
      total: checks.length,
      planned: [],
      existing,
      created,
    },
    secrets,
  };
}

/**
 * Evalúa la frescura de un heartbeat: UP (dentro del periodo), LATE (dentro
 * de la gracia) o DOWN (pasó periodo + gracia → alerta). Es la lógica del
 * dead-man's switch que Healthchecks.io ejecuta; permite validarla con un
 * fixture sin cuenta externa.
 *
 * @param {object} input
 * @param {object} [input.config]
 * @param {object} [input.input]
 * @param {Date | string} [input.now]
 */
export function evaluateMissingPing({ config, input, now = new Date() } = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  const errors = [];
  if (!nowDate) errors.push('now must be a valid date');
  if (!isObject(input)) errors.push('input must be an object');
  const lastPingAt = parseDate(input?.lastPingAt);
  if (!lastPingAt) {
    errors.push('lastPingAt must be a valid ISO date');
  } else if (nowDate && lastPingAt.getTime() > nowDate.getTime()) {
    errors.push('lastPingAt cannot be in the future');
  }
  const cron = input?.cron ?? null;
  let periodMinutes = null;
  if (!nonEmptyString(cron)) {
    errors.push('cron is required');
  } else {
    try {
      periodMinutes = cronPeriodMinutes(cron);
    } catch (error) {
      errors.push(
        `cron inválido: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
  const defaultGrace = config?.provider?.graceMinutes ?? DEFAULT_GRACE_MINUTES;
  const graceMinutes =
    input?.graceMinutes === undefined ? defaultGrace : input.graceMinutes;
  if (
    typeof graceMinutes !== 'number' ||
    !Number.isFinite(graceMinutes) ||
    graceMinutes <= 0
  ) {
    errors.push('graceMinutes must be a positive number');
  }
  const maxDelay =
    config?.provider?.maxCronDelayMinutes ?? MAX_CRON_DELAY_MINUTES;
  if (
    typeof graceMinutes === 'number' &&
    Number.isFinite(graceMinutes) &&
    graceMinutes <= maxDelay
  ) {
    errors.push(`graceMinutes must exceed maxCronDelayMinutes (${maxDelay})`);
  }
  if (errors.length > 0) {
    return {
      kind: EVALUATION_KIND,
      change: 'ci-stage11-dead-man-switch',
      generatedAt: nowDate ? nowDate.toISOString() : null,
      workflow: input?.workflow ?? null,
      status: 'INVALID',
      alert: false,
      verdict: 'FAIL',
      errors: [...new Set(errors)],
    };
  }
  const elapsedMinutes = round2(
    (nowDate.getTime() - lastPingAt.getTime()) / 60_000
  );
  const downAfterMinutes = periodMinutes + graceMinutes;
  const status =
    elapsedMinutes < periodMinutes
      ? 'UP'
      : elapsedMinutes <= downAfterMinutes
        ? 'LATE'
        : 'DOWN';
  return {
    kind: EVALUATION_KIND,
    change: 'ci-stage11-dead-man-switch',
    generatedAt: nowDate.toISOString(),
    workflow: input?.workflow ?? null,
    cron,
    periodMinutes,
    graceMinutes,
    elapsedMinutes,
    dueAt: new Date(
      lastPingAt.getTime() + periodMinutes * 60_000
    ).toISOString(),
    alertAt: new Date(
      lastPingAt.getTime() + downAfterMinutes * 60_000
    ).toISOString(),
    status,
    late: status !== 'UP',
    alert: status === 'DOWN',
    verdict: 'PASS',
    errors: [],
  };
}

function checkWorkflowCoverage({ entries, config, errors, checks, details }) {
  const scheduled = entries.length;
  if (scheduled === 0) {
    errors.push('no hay workflows con schedule activo');
  }
  const missing = entries
    .filter((entry) => entry.heartbeat === null)
    .map((entry) => entry.file);
  if (missing.length > 0) {
    errors.push(`workflows sin heartbeat: ${missing.join(', ')}`);
  }
  const invalidCrons = entries
    .filter((entry) => entry.cronError)
    .map((entry) => `${entry.file}: ${entry.cronError}`);
  if (invalidCrons.length > 0) {
    errors.push(`crons inválidos: ${invalidCrons.join('; ')}`);
  }
  const invalidHeartbeats = entries
    .filter(
      (entry) => entry.heartbeat !== null && entry.heartbeatValid !== true
    )
    .map((entry) => entry.file);
  if (invalidHeartbeats.length > 0) {
    errors.push(
      `heartbeat inválido (condición/needs/curl/secret): ${invalidHeartbeats.join(', ')}`
    );
  }
  const secretMismatches = entries
    .filter((entry) => !entry.secretNames.includes(entry.secretName))
    .map(
      (entry) =>
        `${entry.file}: esperado secrets.${entry.secretName}, encontrado ${entry.secretNames.join(', ') || 'ninguno'}`
    );
  if (secretMismatches.length > 0) {
    errors.push(
      `secrets de heartbeat no coinciden: ${secretMismatches.join('; ')}`
    );
  }
  checks.workflowCoverage =
    scheduled > 0 && missing.length === 0 && invalidCrons.length === 0;
  checks.heartbeatValidity =
    scheduled > 0 &&
    invalidHeartbeats.length === 0 &&
    secretMismatches.length === 0;
  details.scheduledWorkflows = scheduled;
  details.missingHeartbeat = missing;
  details.invalidHeartbeats = invalidHeartbeats;
  details.secretMismatches = secretMismatches;
  details.invalidCrons = invalidCrons;
  details.pairedWorkflow =
    config?.workflows?.pairedWorkflow ?? 'synthetic-monitoring.yml';
}

function checkDocumentation({ config, root, overrides, errors, checks }) {
  const docText = readText(root, config?.docs?.doc ?? '', overrides) ?? '';
  const docOk = Boolean(
    docText &&
    /Healthchecks\.io/i.test(docText) &&
    /Hobbyist/i.test(docText) &&
    /20 checks/.test(docText) &&
    /30 workflows/.test(docText) &&
    /ToS|Terms of Service/i.test(docText) &&
    /https:\/\/healthchecks\.io\/terms/.test(docText) &&
    /self-host/i.test(docText) &&
    /ADR-002/.test(docText) &&
    /al completar/i.test(docText) &&
    /HEALTHCHECKS_PING_URL_/.test(docText) &&
    /credencial|credential/i.test(docText) &&
    /dead-man-switch\.mjs/.test(docText) &&
    /dead-man-ping/.test(docText) &&
    /pendiente|pending|no se ejecut|unverified/i.test(docText) &&
    /BLOCKING/.test(docText)
  );
  checks.documentation = docOk;
  if (!docOk) {
    errors.push(
      'doc must document provider/Hobbyist, ToS, cap finding (30 workflows > 20 checks), ADR-002 ping on completion, credential handling, script/job and pending provisioning/alert'
    );
  }
  const traceText =
    readText(root, config?.docs?.traceability ?? '', overrides) ?? '';
  checks.traceability = Boolean(
    traceText &&
    traceText.includes('ci-stage11-dead-man-switch') &&
    traceText.includes('config/dead-man-switch.json') &&
    traceText.includes('scripts/ci/dead-man-switch.mjs')
  );
  if (!checks.traceability) {
    errors.push(
      'traceability must reference ci-stage11-dead-man-switch, config/dead-man-switch.json and scripts/ci/dead-man-switch.mjs'
    );
  }
  const pipelineText =
    readText(root, 'docs/ci-cd/ci-cd-pipeline-empresarial.md', overrides) ?? '';
  checks.pipeline = pipelineText.includes(PIPELINE_MARK);
  if (!checks.pipeline) {
    errors.push(`pipeline doc must mark ${PIPELINE_MARK}`);
  }
}

function checkDeployAndAggregator({ config, root, overrides, errors, checks }) {
  const deployText =
    readText(root, '.github/workflows/deploy.yml', overrides) ?? '';
  checks.notInDeploy = Boolean(
    deployText && !/^ {2}(?:cd-stage11-)?dead-man-switch:/m.test(deployText)
  );
  if (!checks.notInDeploy) {
    errors.push(
      'deploy.yml must not define a dead-man-switch job (external watchdog, excluded from deploy aggregator)'
    );
  }
  checks.aggregator = Boolean(
    config?.aggregator?.included === false &&
    config?.aggregator?.excludedFrom?.includes('stage11-monitoring') &&
    config?.aggregator?.excludedFrom?.includes('stage11-complete')
  );
  if (!checks.aggregator) {
    errors.push('dead-man switch must be excluded from stage11 aggregators');
  }
}

function checkSamplePing({ config, root, overrides, nowDate, errors, checks }) {
  let sampleOk = false;
  const sampleText =
    readText(root, config?.verification?.samplePing ?? '', overrides) ?? '';
  if (sampleText) {
    try {
      const input = JSON.parse(sampleText);
      const result = evaluateMissingPing({
        config,
        input,
        now: nowDate,
      });
      sampleOk =
        result.verdict === 'PASS' &&
        result.status === 'DOWN' &&
        result.alert === true;
    } catch {
      sampleOk = false;
    }
  }
  checks.samplePing = sampleOk;
  if (!sampleOk) {
    errors.push('sample ping fixture must produce DOWN alert on missed run');
  }
}

/**
 * Verificación offline del change (tasks 1.2-1.4, 2.2).
 *
 * @param {object} input
 * @param {object} input.config
 * @param {string} [input.root]
 * @param {Date | string} [input.now]
 * @param {Record<string, string>} [input.overrides]
 */
export function verifyDeadManSwitch({
  config,
  root = process.cwd(),
  now = new Date(),
  overrides = {},
} = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return {
      kind: REPORT_KIND,
      change: 'ci-stage11-dead-man-switch',
      verdict: 'FAIL',
      checks: {},
      details: {},
      errors: ['now must be a valid date'],
    };
  }
  const errors = [];
  const checks = {};
  const details = {};
  const configErrors = validateConfig(config);
  checks.config = configErrors.length === 0;
  errors.push(...configErrors);

  const entries = scanScheduledWorkflows({
    workflowsDir: config?.workflows?.dir ?? '.github/workflows',
    root,
    config,
  });
  checkWorkflowCoverage({ entries, config, errors, checks, details });

  checks.grace = Boolean(
    typeof config?.provider?.graceMinutes === 'number' &&
    typeof config?.provider?.maxCronDelayMinutes === 'number' &&
    config.provider.graceMinutes > config.provider.maxCronDelayMinutes
  );
  if (!checks.grace) {
    errors.push(
      'graceMinutes must exceed maxCronDelayMinutes (cron delay tolerance)'
    );
  }

  const freeCap = config?.provider?.freeChecks ?? FREE_CHECK_CAP;
  const withinFreeCap = details.scheduledWorkflows <= freeCap;
  details.cap = {
    scheduled: details.scheduledWorkflows,
    freeCheckCap: freeCap,
    withinFreeCap,
    overflow: Math.max(0, details.scheduledWorkflows - freeCap),
  };

  checkDocumentation({ config, root, overrides, errors, checks });
  checkDeployAndAggregator({ config, root, overrides, errors, checks });
  checkSamplePing({
    config,
    root,
    overrides,
    nowDate,
    errors,
    checks,
  });

  const uniqueErrors = [...new Set(errors)];
  return {
    kind: REPORT_KIND,
    change: 'ci-stage11-dead-man-switch',
    generatedAt: nowDate.toISOString(),
    verdict: uniqueErrors.length === 0 ? 'PASS' : 'FAIL',
    checks,
    details,
    errors: uniqueErrors,
  };
}

function runVerify(args, nowDate) {
  let config;
  try {
    config = readJson(args.config || DEFAULT_CONFIG_PATH, 'config');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const report = verifyDeadManSwitch({
    config,
    root: process.cwd(),
    now: nowDate,
  });
  try {
    writeJson(
      args.out || `${DEFAULT_OUT_DIR}/dead-man-switch-verify.json`,
      report
    );
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  console.log(
    `Dead-man switch verify ${report.verdict} (${report.errors.length} error(s))`
  );
  return report.verdict === 'PASS' ? 0 : 1;
}

function runPlan(args) {
  let config;
  try {
    config = readJson(args.config || DEFAULT_CONFIG_PATH, 'config');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const plan = buildProvisionPlan({
    config,
    root: process.cwd(),
    workflowsDir: args['workflows-dir'],
  });
  try {
    writeJson(args.out || `${DEFAULT_OUT_DIR}/dead-man-switch-plan.json`, plan);
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  console.log(
    `Dead-man switch plan: ${plan.scheduledCount} scheduled workflows, ` +
      `cap ${plan.freeCheckCap} (withinFreeCap=${plan.withinFreeCap}, overflow=${plan.overflow}), ` +
      `missingHeartbeat=${plan.missingHeartbeat.length}, invalidHeartbeats=${plan.invalidHeartbeats.length}`
  );
  return 0;
}

async function runProvision(args) {
  let config;
  try {
    config = readJson(args.config || DEFAULT_CONFIG_PATH, 'config');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const plan = buildProvisionPlan({ config, root: process.cwd() });
  const apiKeyEnv = config?.provider?.apiKeyEnv || 'HEALTHCHECKS_API_KEY';
  const outcome = await provisionChecks({
    checks: plan.checks,
    apiKey: process.env[apiKeyEnv],
    baseUrl: args['base-url'] || config?.provider?.managementApiBaseUrl,
    hostedBaseUrl:
      config?.provider?.managementApiBaseUrl || HOSTED_API_BASE_URL,
    freeCap: config?.provider?.freeChecks ?? FREE_CHECK_CAP,
    apply: args.apply === true || args.apply === 'true',
  }).catch((error) => {
    console.error(
      `::error::${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  });
  if (!outcome) return 1;
  try {
    writeJson(
      args.out || `${DEFAULT_OUT_DIR}/dead-man-switch-provision.json`,
      outcome.report
    );
    if (nonEmptyString(args['secrets-out']) && outcome.secrets.length > 0) {
      writeSecretsFile(args['secrets-out'], outcome.secrets);
      console.error(
        `Ping URLs guardadas en ${args['secrets-out']} (modo 0600, no impresas).`
      );
    }
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  console.log(JSON.stringify(outcome.report, null, 2));
  return 0;
}

function runEvaluate(args, nowDate) {
  if (!nonEmptyString(args.input)) {
    console.error(
      'Usage: dead-man-switch.mjs evaluate --input <json> [--config path] [--now ISO] [--out path]'
    );
    return 2;
  }
  let config;
  let input;
  try {
    config = readJson(args.config || DEFAULT_CONFIG_PATH, 'config');
    input = readJson(args.input, 'ping input');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const report = evaluateMissingPing({ config, input, now: nowDate });
  try {
    writeJson(
      args.out || `${DEFAULT_OUT_DIR}/dead-man-switch-evaluation.json`,
      report
    );
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  console.log(
    `Dead-man switch evaluation ${report.verdict}: status ${report.status} alert=${report.alert}`
  );
  return report.verdict === 'PASS' ? 0 : 1;
}

async function main(argv) {
  const [subcommand, ...rest] = argv;
  const args = parseArgs(rest);
  const nowDate = args.now ? parseDate(args.now) : new Date();
  if (args.now && !nowDate) {
    console.error(`Invalid --now value: ${args.now}`);
    return 2;
  }
  if (subcommand === 'verify') return runVerify(args, nowDate);
  if (subcommand === 'plan') return runPlan(args);
  if (subcommand === 'provision') return runProvision(args);
  if (subcommand === 'evaluate') return runEvaluate(args, nowDate);
  console.error(
    'Usage: dead-man-switch.mjs <verify|plan|provision|evaluate> [options]'
  );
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
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(
        `::error::${error instanceof Error ? error.message : String(error)}`
      );
      process.exitCode = 1;
    });
}
