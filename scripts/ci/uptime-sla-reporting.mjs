#!/usr/bin/env node

// ============================================================================
// uptime-sla-reporting.mjs — Uptime SLA reporting (99.9%) + external watchdog
// (Stage 11, change `cd-stage11-uptime-sla-reporting`).
// ADVISORY: reporte/notificación; excluido de los agregadores
// stage11-monitoring / stage11-complete; sin job en deploy.yml.
// ============================================================================
// Subcomandos:
//   verify [--config config/uptime-sla-reporting.json] [--now ISO] [--out path]
//     Valida proveedor Healthchecks.io (Hobbyist, ToS verificado), tolerancia
//     > retraso esperado, heartbeat en synthetic-monitoring.yml, definición de
//     uptime desde tráfico real (ALB/Prometheus, 99.9%, ventana móvil),
//     documentación, trazabilidad, pipeline mark, exclusión de agregadores y
//     fixtures de ejemplo.
//   uptime --input <json> [--config ...] [--now ISO] [--out path]
//     Calcula uptime desde tráfico real (ALB/Prometheus), excluyendo tráfico
//     marcado (traffic_marker="user"), y lo compara con el target 99.9%.
//   watchdog --input <json> [--config ...] [--now ISO] [--out path]
//     Evalúa el heartbeat cron: UP / LATE / DOWN. Alerta cuando pasan
//     periodo + gracia/tolerancia sin ping (corrida perdida).
//
// Exit: 0 PASS/OK; 1 FAIL; 2 uso/lectura/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';

export const REPORT_KIND = 'stage11-uptime-sla-reporting';
export const UPTIME_REPORT_KIND = 'stage11-uptime-sla-report';
export const WATCHDOG_KIND = 'stage11-uptime-watchdog-evaluation';
export const DEFAULT_CONFIG_PATH = 'config/uptime-sla-reporting.json';
export const DEFAULT_VERIFY_OUT_PATH =
  'stage11-reports/uptime-sla-reporting.json';
export const DEFAULT_UPTIME_OUT_PATH = 'stage11-reports/uptime-sla-report.json';
export const DEFAULT_WATCHDOG_OUT_PATH = 'stage11-reports/uptime-watchdog.json';
export const PIPELINE_MARK =
  'cd-stage11-uptime-sla-reporting [ADVISORY] (exists)';
export const WATCHDOG_PING_SECRET = 'HEALTHCHECKS_PING_URL';
export const EXPECTED_CRON = '0 */6 * * *';
export const PERIOD_MINUTES = 360;
export const GRACE_MINUTES = 900;
export const TOLERANCE_MINUTES = 900;
export const EXPECTED_DELAY_MINUTES = 840;
export const TARGET_PERCENT = 99.9;
export const DEFAULT_WINDOW_DAYS = 30;
export const ALLOWED_WINDOW_DAYS = [30, 90];
export const REQUIRED_SOURCES = ['alb', 'prometheus'];
const DAY_MS = 86_400_000;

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

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

function readText(root, relativePath, overrides = {}) {
  if (Object.prototype.hasOwnProperty.call(overrides, relativePath)) {
    const value = overrides[relativePath];
    return typeof value === 'string' ? value : null;
  }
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

export function validateConfig(config) {
  const errors = [];
  if (!isObject(config)) return ['config must be an object'];
  if (config.change !== 'cd-stage11-uptime-sla-reporting') {
    errors.push('change must be cd-stage11-uptime-sla-reporting');
  }
  if (config.verdict !== 'ADVISORY') {
    errors.push('verdict must be ADVISORY');
  }
  if (!nonEmptyString(config.owner)) errors.push('owner is required');
  if (config.dependsOn !== 'cd-stage11-synthetic-activation') {
    errors.push('dependsOn must be cd-stage11-synthetic-activation');
  }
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
    if (provider.freeChecks !== 20) {
      errors.push('provider.freeChecks must be 20');
    }
    if (provider.pingUrlSecret !== WATCHDOG_PING_SECRET) {
      errors.push(`provider.pingUrlSecret must be ${WATCHDOG_PING_SECRET}`);
    }
    if (provider.pingMethod !== 'GET') {
      errors.push('provider.pingMethod must be GET');
    }
    if (provider.heartbeatMode !== 'cron') {
      errors.push('provider.heartbeatMode must be cron');
    }
    if (provider.checkSchedule !== EXPECTED_CRON) {
      errors.push(`provider.checkSchedule must be ${EXPECTED_CRON}`);
    }
    if (provider.periodMinutes !== PERIOD_MINUTES) {
      errors.push(`provider.periodMinutes must be ${PERIOD_MINUTES}`);
    }
    if (provider.graceMinutes !== GRACE_MINUTES) {
      errors.push(`provider.graceMinutes must be ${GRACE_MINUTES}`);
    }
    if (provider.toleranceMinutes !== TOLERANCE_MINUTES) {
      errors.push(`provider.toleranceMinutes must be ${TOLERANCE_MINUTES}`);
    }
    if (provider.expectedScheduleDelayMinutes !== EXPECTED_DELAY_MINUTES) {
      errors.push(
        `provider.expectedScheduleDelayMinutes must be ${EXPECTED_DELAY_MINUTES} (14h)`
      );
    }
    if (
      typeof provider.toleranceMinutes !== 'number' ||
      typeof provider.expectedScheduleDelayMinutes !== 'number' ||
      !(provider.toleranceMinutes > provider.expectedScheduleDelayMinutes)
    ) {
      errors.push(
        'provider.toleranceMinutes must exceed expectedScheduleDelayMinutes'
      );
    }
    if (provider.graceMinutes !== provider.toleranceMinutes) {
      errors.push('provider.graceMinutes must equal toleranceMinutes');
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
      if (!nonEmptyString(tos.pricingUrl)) {
        errors.push('provider.tos.pricingUrl is required');
      }
      if (!nonEmptyString(tos.faqUrl)) {
        errors.push('provider.tos.faqUrl is required');
      }
      if (!parseDate(tos.verifiedAt)) {
        errors.push('provider.tos.verifiedAt must be a valid date');
      }
      if (!nonEmptyString(tos.termsLastUpdated)) {
        errors.push('provider.tos.termsLastUpdated is required');
      }
      if (!nonEmptyString(tos.commercialUse)) {
        errors.push('provider.tos.commercialUse is required');
      }
      if (!['verified', 'verified-with-caveat'].includes(tos.result)) {
        errors.push(
          'provider.tos.result must be verified or verified-with-caveat'
        );
      }
    }
    const alternatives = provider.alternatives;
    if (!isObject(alternatives)) {
      errors.push('provider.alternatives is required');
    } else {
      if (
        !isObject(alternatives['better-stack']) ||
        alternatives['better-stack'].freeChecks !== 10
      ) {
        errors.push('provider.alternatives.better-stack.freeChecks must be 10');
      }
      if (
        !isObject(alternatives.cronitor) ||
        alternatives.cronitor.freeChecks !== 5
      ) {
        errors.push('provider.alternatives.cronitor.freeChecks must be 5');
      }
      if (
        !isObject(alternatives.uptimerobot) ||
        alternatives.uptimerobot.heartbeatIncluded !== false
      ) {
        errors.push(
          'provider.alternatives.uptimerobot.heartbeatIncluded must be false'
        );
      }
    }
    const provisioning = provider.provisioning;
    if (
      !isObject(provisioning) ||
      !['pending-external-account', 'configured'].includes(
        provisioning.status
      ) ||
      provisioning.secretName !== WATCHDOG_PING_SECRET
    ) {
      errors.push(
        `provider.provisioning must define status (pending-external-account|configured) and secretName ${WATCHDOG_PING_SECRET}`
      );
    }
  }
  const workflow = config.workflow;
  if (
    !isObject(workflow) ||
    workflow.path !== '.github/workflows/synthetic-monitoring.yml' ||
    workflow.job !== 'monitoring-synthetic-scan' ||
    workflow.expectedCron !== EXPECTED_CRON ||
    !nonEmptyString(workflow.heartbeatStep)
  ) {
    errors.push(
      'workflow must target .github/workflows/synthetic-monitoring.yml, job monitoring-synthetic-scan, cron 0 */6 * * * and a heartbeatStep'
    );
  }
  const uptime = config.uptime;
  if (!isObject(uptime)) {
    errors.push('uptime is required');
  } else {
    if (uptime.targetPercent !== TARGET_PERCENT) {
      errors.push(`uptime.targetPercent must be ${TARGET_PERCENT}`);
    }
    if (
      typeof uptime.windowDays !== 'number' ||
      !ALLOWED_WINDOW_DAYS.includes(uptime.windowDays) ||
      !Array.isArray(uptime.allowedWindowDays) ||
      !uptime.allowedWindowDays.includes(uptime.windowDays)
    ) {
      errors.push(
        'uptime.windowDays must be 30 or 90 and be included in allowedWindowDays'
      );
    }
    if (uptime.rolling !== true) {
      errors.push('uptime.rolling must be true');
    }
    if (
      !Array.isArray(uptime.sources) ||
      !REQUIRED_SOURCES.every((source) => uptime.sources.includes(source))
    ) {
      errors.push('uptime.sources must include alb and prometheus');
    }
    if (uptime.primarySource !== 'alb') {
      errors.push('uptime.primarySource must be alb');
    }
    const comp = uptime.computation;
    if (!isObject(comp)) {
      errors.push('uptime.computation is required');
    } else {
      if (comp.excludeMarkedTraffic !== true) {
        errors.push('uptime.computation.excludeMarkedTraffic must be true');
      }
      if (comp.trafficMarkerLabel !== 'traffic_marker') {
        errors.push(
          'uptime.computation.trafficMarkerLabel must be traffic_marker'
        );
      }
      if (comp.userValue !== 'user') {
        errors.push('uptime.computation.userValue must be user');
      }
      const query = String(comp.prometheusQuery || '');
      if (
        !query.includes('traffic_marker="user"') ||
        !query.includes('status_code!~"5.."')
      ) {
        errors.push(
          'uptime.computation.prometheusQuery must filter traffic_marker="user" and status_code!~"5.."'
        );
      }
      if (comp.albNamespace !== 'AWS/ApplicationELB') {
        errors.push(
          'uptime.computation.albNamespace must be AWS/ApplicationELB'
        );
      }
      if (
        comp.albTotalMetric !== 'RequestCount' ||
        comp.albBadMetric !== 'HTTPCode_Target_5XX_Count'
      ) {
        errors.push(
          'uptime.computation ALB metrics must be RequestCount and HTTPCode_Target_5XX_Count'
        );
      }
    }
    if (uptime.reportKind !== UPTIME_REPORT_KIND) {
      errors.push(`uptime.reportKind must be ${UPTIME_REPORT_KIND}`);
    }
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
    verification.script !== 'scripts/ci/uptime-sla-reporting.mjs' ||
    !nonEmptyString(verification.sampleTraffic) ||
    !nonEmptyString(verification.sampleWatchdog)
  ) {
    errors.push(
      'verification must define script, sampleTraffic and sampleWatchdog'
    );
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

export function evaluateUptime({ config, input, now = new Date() } = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  const errors = [];
  if (!nowDate) errors.push('now must be a valid date');
  if (!isObject(input)) errors.push('input must be an object');
  const targetPercent = config?.uptime?.targetPercent ?? TARGET_PERCENT;
  const allowedWindowDays =
    config?.uptime?.allowedWindowDays ?? ALLOWED_WINDOW_DAYS;
  const defaultWindowDays = config?.uptime?.windowDays ?? DEFAULT_WINDOW_DAYS;
  const source = nonEmptyString(input?.source)
    ? input.source
    : (config?.uptime?.primarySource ?? 'alb');
  const sources = config?.uptime?.sources ?? REQUIRED_SOURCES;
  if (!sources.includes(source)) {
    errors.push(`source must be one of ${sources.join(', ')}`);
  }
  const numbers = {
    totalRequests: input?.totalRequests,
    badRequests: input?.badRequests,
    markedRequests: input?.markedRequests ?? 0,
    markedBadRequests: input?.markedBadRequests ?? 0,
  };
  for (const [name, value] of Object.entries(numbers)) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      errors.push(`${name} must be a non-negative number`);
    }
  }
  if (
    typeof numbers.totalRequests === 'number' &&
    typeof numbers.badRequests === 'number' &&
    numbers.badRequests > numbers.totalRequests
  ) {
    errors.push('badRequests cannot exceed totalRequests');
  }
  if (
    typeof numbers.totalRequests === 'number' &&
    typeof numbers.markedRequests === 'number' &&
    numbers.markedRequests > numbers.totalRequests
  ) {
    errors.push('markedRequests cannot exceed totalRequests');
  }
  if (
    typeof numbers.markedRequests === 'number' &&
    typeof numbers.markedBadRequests === 'number' &&
    numbers.markedBadRequests > numbers.markedRequests
  ) {
    errors.push('markedBadRequests cannot exceed markedRequests');
  }
  if (
    typeof numbers.badRequests === 'number' &&
    typeof numbers.markedBadRequests === 'number' &&
    numbers.markedBadRequests > numbers.badRequests
  ) {
    errors.push('markedBadRequests cannot exceed badRequests');
  }
  if (
    typeof numbers.totalRequests === 'number' &&
    typeof numbers.markedRequests === 'number' &&
    typeof numbers.badRequests === 'number' &&
    typeof numbers.markedBadRequests === 'number' &&
    numbers.badRequests - numbers.markedBadRequests >
      numbers.totalRequests - numbers.markedRequests
  ) {
    errors.push('user bad requests cannot exceed user requests');
  }
  let windowStart = null;
  let windowEnd = null;
  if (input?.windowStart !== undefined || input?.windowEnd !== undefined) {
    windowStart = parseDate(input?.windowStart);
    windowEnd = parseDate(input?.windowEnd);
    if (!windowStart || !windowEnd || windowStart >= windowEnd) {
      errors.push(
        'windowStart and windowEnd must be valid ISO dates with start < end'
      );
    }
  } else if (nowDate) {
    windowEnd = nowDate;
    windowStart = new Date(nowDate.getTime() - defaultWindowDays * DAY_MS);
  }
  let windowDays = defaultWindowDays;
  if (windowStart && windowEnd) {
    windowDays = Math.round(
      (windowEnd.getTime() - windowStart.getTime()) / DAY_MS
    );
    if (!allowedWindowDays.includes(windowDays)) {
      errors.push(
        `window must cover ${allowedWindowDays.join(' or ')} days (got ${windowDays})`
      );
    }
  }
  if (errors.length > 0) {
    return {
      kind: UPTIME_REPORT_KIND,
      change: 'cd-stage11-uptime-sla-reporting',
      generatedAt: nowDate ? nowDate.toISOString() : null,
      source,
      uptimePercent: null,
      targetPercent,
      meetsTarget: false,
      status: 'INVALID',
      verdict: 'FAIL',
      errors: [...new Set(errors)],
    };
  }
  const userRequests = numbers.totalRequests - numbers.markedRequests;
  const userBadRequests = numbers.badRequests - numbers.markedBadRequests;
  const userGoodRequests = userRequests - userBadRequests;
  const uptimePercent =
    userRequests > 0 ? round4((userGoodRequests / userRequests) * 100) : 0;
  const totalMinutes = windowDays * 24 * 60;
  const allowedDowntimeMinutes = round2(
    totalMinutes * (1 - targetPercent / 100)
  );
  const observedDowntimeMinutes =
    userRequests > 0
      ? round2((userBadRequests / userRequests) * totalMinutes)
      : totalMinutes;
  const meetsTarget = uptimePercent >= targetPercent;
  return {
    kind: UPTIME_REPORT_KIND,
    change: 'cd-stage11-uptime-sla-reporting',
    generatedAt: nowDate.toISOString(),
    source,
    window: {
      start: windowStart.toISOString(),
      end: windowEnd.toISOString(),
      days: windowDays,
      rolling: config?.uptime?.rolling ?? true,
    },
    requests: {
      total: numbers.totalRequests,
      bad: numbers.badRequests,
      markedExcluded: numbers.markedRequests,
      markedBadExcluded: numbers.markedBadRequests,
      userRequests,
      userBadRequests,
      userGoodRequests,
    },
    uptimePercent,
    targetPercent,
    meetsTarget,
    downtime: {
      allowedMinutes: allowedDowntimeMinutes,
      observedMinutes: observedDowntimeMinutes,
    },
    status: meetsTarget ? 'MEETS_TARGET' : 'BELOW_TARGET',
    verdict: 'PASS',
    errors: [],
  };
}

export function evaluateWatchdog({ config, input, now = new Date() } = {}) {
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
  const expectedCron =
    input?.expectedCron ?? config?.provider?.checkSchedule ?? EXPECTED_CRON;
  if (expectedCron !== (config?.provider?.checkSchedule ?? EXPECTED_CRON)) {
    errors.push('expectedCron must match provider.checkSchedule');
  }
  const periodMinutes = config?.provider?.periodMinutes ?? PERIOD_MINUTES;
  const graceMinutes = config?.provider?.graceMinutes ?? GRACE_MINUTES;
  const toleranceMinutes =
    config?.provider?.toleranceMinutes ?? TOLERANCE_MINUTES;
  const expectedDelay =
    config?.provider?.expectedScheduleDelayMinutes ?? EXPECTED_DELAY_MINUTES;
  if (!(toleranceMinutes > expectedDelay)) {
    errors.push('toleranceMinutes must exceed expectedScheduleDelayMinutes');
  }
  if (errors.length > 0) {
    return {
      kind: WATCHDOG_KIND,
      change: 'cd-stage11-uptime-sla-reporting',
      generatedAt: nowDate ? nowDate.toISOString() : null,
      provider: config?.provider?.selected ?? null,
      status: 'INVALID',
      alert: false,
      verdict: 'FAIL',
      errors: [...new Set(errors)],
    };
  }
  const elapsedMinutes = round2(
    (nowDate.getTime() - lastPingAt.getTime()) / 60_000
  );
  const lateAfterMinutes = periodMinutes;
  const downAfterMinutes = periodMinutes + graceMinutes;
  const status =
    elapsedMinutes < lateAfterMinutes
      ? 'UP'
      : elapsedMinutes <= downAfterMinutes
        ? 'LATE'
        : 'DOWN';
  return {
    kind: WATCHDOG_KIND,
    change: 'cd-stage11-uptime-sla-reporting',
    generatedAt: nowDate.toISOString(),
    provider: config?.provider?.selected ?? null,
    lastPingAt: lastPingAt.toISOString(),
    expectedCron,
    periodMinutes,
    graceMinutes,
    toleranceMinutes,
    expectedScheduleDelayMinutes: expectedDelay,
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

function checkProviderDecision({ config, errors, checks }) {
  const provider = config?.provider;
  const tos = provider?.tos;
  const ok = Boolean(
    provider?.selected === 'healthchecks.io' &&
    provider?.plan === 'Hobbyist' &&
    provider?.freeChecks === 20 &&
    provider?.pingUrlSecret === WATCHDOG_PING_SECRET &&
    provider?.checkSchedule === EXPECTED_CRON &&
    provider?.periodMinutes === PERIOD_MINUTES &&
    provider?.graceMinutes === GRACE_MINUTES &&
    provider?.toleranceMinutes > provider?.expectedScheduleDelayMinutes &&
    provider?.graceMinutes === provider?.toleranceMinutes &&
    tos &&
    tos.termsUrl?.startsWith('https://healthchecks.io/') &&
    tos.verifiedAt &&
    tos.commercialUse &&
    ['verified', 'verified-with-caveat'].includes(tos.result) &&
    provider?.alternatives?.uptimerobot?.heartbeatIncluded === false
  );
  checks.providerDecision = ok;
  if (!ok) {
    errors.push(
      'provider decision must select Healthchecks.io Hobbyist with verified ToS, heartbeat, tolerance > delay and UptimeRobot excluded'
    );
  }
}

function checkWorkflow({ config, root, overrides, errors, checks }) {
  const workflowText =
    readText(root, config?.workflow?.path ?? '', overrides) ?? '';
  const failures = [];
  if (!workflowText) {
    failures.push(`missing workflow ${config?.workflow?.path}`);
  } else {
    if (!workflowText.includes(`cron: '${EXPECTED_CRON}'`)) {
      failures.push('synthetic-monitoring.yml must keep cron 0 */6 * * *');
    }
    if (
      !workflowText.includes("if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'")
    ) {
      failures.push(
        'synthetic-monitoring.yml must keep the SYNTHETIC_MONITORING_ENABLED gate'
      );
    }
    if (!workflowText.includes('--grep @smoke')) {
      failures.push('synthetic-monitoring.yml must keep --grep @smoke');
    }
    if (/checkly/i.test(workflowText)) {
      failures.push('synthetic-monitoring.yml must not use Checkly');
    }
    const stepName = config?.workflow?.heartbeatStep ?? '';
    if (!stepName || !workflowText.includes(stepName)) {
      failures.push(
        `synthetic-monitoring.yml must include heartbeat step "${stepName}"`
      );
    }
    if (
      !workflowText.includes('if: always()') ||
      !workflowText.includes(`secrets.${WATCHDOG_PING_SECRET}`) ||
      !workflowText.includes(WATCHDOG_PING_SECRET) ||
      !/curl\s+-fsS/.test(workflowText) ||
      !workflowText.includes('--retry 3') ||
      !workflowText.includes('--max-time 10')
    ) {
      failures.push(
        'heartbeat step must run if: always(), use secrets.HEALTHCHECKS_PING_URL and curl -fsS --retry 3 --max-time 10'
      );
    }
  }
  checks.workflow = failures.length === 0;
  errors.push(...failures);
}

function checkUptimeDefinition({ config, docText, errors, checks }) {
  const uptime = config?.uptime;
  const comp = uptime?.computation;
  const configOk = Boolean(
    uptime?.targetPercent === TARGET_PERCENT &&
    ALLOWED_WINDOW_DAYS.includes(uptime?.windowDays) &&
    uptime?.rolling === true &&
    REQUIRED_SOURCES.every((source) => uptime?.sources?.includes(source)) &&
    uptime?.primarySource === 'alb' &&
    comp?.excludeMarkedTraffic === true &&
    comp?.trafficMarkerLabel === 'traffic_marker' &&
    comp?.userValue === 'user' &&
    String(comp?.prometheusQuery || '').includes('traffic_marker="user"') &&
    String(comp?.prometheusQuery || '').includes('status_code!~"5.."') &&
    comp?.albTotalMetric === 'RequestCount' &&
    comp?.albBadMetric === 'HTTPCode_Target_5XX_Count'
  );
  const docOk = Boolean(
    docText &&
    /99\.9%/.test(docText) &&
    /ALB/.test(docText) &&
    /Prometheus/.test(docText) &&
    /traffic_marker/.test(docText) &&
    /ventana/i.test(docText) &&
    /30 d[ií]as|30 days/i.test(docText)
  );
  checks.uptimeDefinition = configOk;
  checks.uptimeDocumentation = docOk;
  if (!configOk) {
    errors.push(
      'uptime must target 99.9% over a rolling 30/90-day window from real ALB/Prometheus traffic excluding marked traffic'
    );
  }
  if (!docOk) {
    errors.push(
      'doc must define uptime window and computation from real ALB/Prometheus traffic'
    );
  }
}

export function verifyUptimeSlaReporting({
  config,
  root = process.cwd(),
  now = new Date(),
  overrides = {},
} = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return {
      kind: REPORT_KIND,
      verdict: 'FAIL',
      checks: {},
      errors: ['now must be a valid date'],
    };
  }
  const errors = [];
  const checks = {};
  const configErrors = validateConfig(config);
  checks.config = configErrors.length === 0;
  errors.push(...configErrors);

  checkProviderDecision({ config, errors, checks });

  checkWorkflow({ config, root, overrides, errors, checks });

  const docText = readText(root, config?.docs?.doc ?? '', overrides) ?? '';
  checkUptimeDefinition({ config, docText, errors, checks });

  const docOk = Boolean(
    docText &&
    /Healthchecks\.io/i.test(docText) &&
    /Hobbyist/i.test(docText) &&
    /20 checks/.test(docText) &&
    /ToS|Terms of Service/i.test(docText) &&
    /https:\/\/healthchecks\.io\/terms/.test(docText) &&
    /UptimeRobot/i.test(docText) &&
    /heartbeat/i.test(docText) &&
    /HEALTHCHECKS_PING_URL/.test(docText) &&
    /\.github\/workflows\/synthetic-monitoring\.yml/.test(docText) &&
    /config\/uptime-sla-reporting\.json/.test(docText) &&
    /900/.test(docText) &&
    /14\s*h/i.test(docText) &&
    /6\s*h/i.test(docText) &&
    /ADVISORY/.test(docText) &&
    /excluido|excluded/i.test(docText) &&
    /no se ejecut|unverified|pendiente/i.test(docText)
  );
  checks.documentation = docOk;
  if (!docOk) {
    errors.push(
      'doc must document provider/ToS verification, tolerance, heartbeat secret, real-traffic uptime, ADVISORY exclusion and pending staging validation'
    );
  }

  const traceText =
    readText(root, config?.docs?.traceability ?? '', overrides) ?? '';
  checks.traceability = Boolean(
    traceText.includes('cd-stage11-uptime-sla-reporting') &&
    traceText.includes('config/uptime-sla-reporting.json') &&
    traceText.includes('.github/workflows/synthetic-monitoring.yml')
  );
  if (!checks.traceability) {
    errors.push(
      'traceability must reference cd-stage11-uptime-sla-reporting, config/uptime-sla-reporting.json and the workflow'
    );
  }

  const pipelineText =
    readText(root, 'docs/ci-cd/ci-cd-pipeline-empresarial.md', overrides) ?? '';
  checks.pipeline = pipelineText.includes(PIPELINE_MARK);
  if (!checks.pipeline) {
    errors.push(`pipeline doc must mark ${PIPELINE_MARK}`);
  }

  const deployText =
    readText(root, '.github/workflows/deploy.yml', overrides) ?? '';
  checks.notInDeploy = Boolean(
    deployText &&
    !/^ {2}cd-stage11-uptime-sla-reporting:/m.test(deployText) &&
    !/^ {2}uptime-sla-reporting:/m.test(deployText)
  );
  if (!checks.notInDeploy) {
    errors.push(
      'deploy.yml must not define cd-stage11-uptime-sla-reporting (ADVISORY external watchdog)'
    );
  }

  checks.aggregator = Boolean(
    config?.aggregator?.included === false &&
    config?.aggregator?.excludedFrom?.includes('stage11-monitoring') &&
    config?.aggregator?.excludedFrom?.includes('stage11-complete')
  );
  if (!checks.aggregator) {
    errors.push(
      'uptime SLA reporting must be excluded from stage11 aggregators'
    );
  }

  let sampleTrafficOk = false;
  const trafficText = readText(
    root,
    config?.verification?.sampleTraffic ?? '',
    overrides
  );
  if (trafficText) {
    try {
      const input = JSON.parse(trafficText);
      const result = evaluateUptime({ config, input, now: nowDate });
      sampleTrafficOk =
        result.verdict === 'PASS' && result.meetsTarget === true;
    } catch {
      sampleTrafficOk = false;
    }
  }
  checks.sampleTraffic = sampleTrafficOk;
  if (!sampleTrafficOk) {
    errors.push(
      'sample traffic fixture must compute uptime >= 99.9% excluding marked traffic'
    );
  }

  let sampleWatchdogOk = false;
  const watchdogText = readText(
    root,
    config?.verification?.sampleWatchdog ?? '',
    overrides
  );
  if (watchdogText) {
    try {
      const input = JSON.parse(watchdogText);
      const result = evaluateWatchdog({ config, input, now: nowDate });
      sampleWatchdogOk =
        result.verdict === 'PASS' &&
        result.status === 'DOWN' &&
        result.alert === true;
    } catch {
      sampleWatchdogOk = false;
    }
  }
  checks.sampleWatchdog = sampleWatchdogOk;
  if (!sampleWatchdogOk) {
    errors.push(
      'sample watchdog fixture must produce DOWN alert on missed run'
    );
  }

  const uniqueErrors = [...new Set(errors)];
  return {
    kind: REPORT_KIND,
    change: 'cd-stage11-uptime-sla-reporting',
    generatedAt: nowDate.toISOString(),
    verdict: uniqueErrors.length === 0 ? 'PASS' : 'FAIL',
    checks,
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
  const report = verifyUptimeSlaReporting({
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
    `Uptime SLA reporting verify ${report.verdict} (${report.errors.length} error(s))`
  );
  return report.verdict === 'PASS' ? 0 : 1;
}

function runUptime(args, nowDate) {
  if (!nonEmptyString(args.input)) {
    console.error(
      'Usage: uptime-sla-reporting.mjs uptime --input <json> [--config path] [--now ISO] [--out path]'
    );
    return 2;
  }
  let config;
  let input;
  try {
    config = readJson(args.config || DEFAULT_CONFIG_PATH, 'config');
    input = readJson(args.input, 'traffic input');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const report = evaluateUptime({ config, input, now: nowDate });
  try {
    writeJson(args.out || DEFAULT_UPTIME_OUT_PATH, report);
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  console.log(
    `Uptime report ${report.verdict}: ${report.uptimePercent ?? 'n/a'}% (${report.status})`
  );
  return report.verdict === 'PASS' ? 0 : 1;
}

function runWatchdog(args, nowDate) {
  if (!nonEmptyString(args.input)) {
    console.error(
      'Usage: uptime-sla-reporting.mjs watchdog --input <json> [--config path] [--now ISO] [--out path]'
    );
    return 2;
  }
  let config;
  let input;
  try {
    config = readJson(args.config || DEFAULT_CONFIG_PATH, 'config');
    input = readJson(args.input, 'watchdog input');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const report = evaluateWatchdog({ config, input, now: nowDate });
  try {
    writeJson(args.out || DEFAULT_WATCHDOG_OUT_PATH, report);
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  console.log(
    `Watchdog evaluation ${report.verdict}: status ${report.status} alert=${report.alert}`
  );
  return report.verdict === 'PASS' ? 0 : 1;
}

function main(argv) {
  const [subcommand, ...rest] = argv;
  const args = parseArgs(rest);
  const nowDate = args.now ? parseDate(args.now) : new Date();
  if (args.now && !nowDate) {
    console.error(`Invalid --now value: ${args.now}`);
    return 2;
  }
  if (subcommand === 'verify') return runVerify(args, nowDate);
  if (subcommand === 'uptime') return runUptime(args, nowDate);
  if (subcommand === 'watchdog') return runWatchdog(args, nowDate);
  console.error(
    'Usage: uptime-sla-reporting.mjs <verify|uptime|watchdog> [options]'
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
  process.exitCode = main(process.argv.slice(2));
}
