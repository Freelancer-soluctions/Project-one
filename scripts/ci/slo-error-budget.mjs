#!/usr/bin/env node

// ============================================================================
// slo-error-budget.mjs — SLO monitoring + error budget policy (Stage 11,
// change `cd-stage11-slo-error-budget`).
// ============================================================================
// Subcomandos:
//   verify [--config config/slo-error-budget.json] [--now ISO] [--out path]
//     Valida SLI/SLO/ventana/owner, reglas de burn-rate 14.4x/6x/1x en
//     deploy/observability/alert-rules.yml, exclusion de trafico marcado
//     (traffic_marker="user"), guia low-traffic por servicio, wiring con Stage 9
//     (--error-budget-state), job de deploy.yml, docs, trazabilidad y pipeline.
//   alerts --input <json> [--config ...] [--now ISO] [--out path]
//     Evalua las reglas de burn-rate con datos de ventanas (carga sintetica);
//     excluye trafico marcado y reporta que alertas disparan (page/ticket).
//   budget-state --input <json> [--config ...] [--now ISO] [--out path]
//     Genera el budget-state artifact (kind stage11-error-budget-state) que
//     consume el gate Stage 9: consumo %, freeze si supera 100% y postmortem
//     obligatorio si un incidente consume >20% del budget.
//
// Exit: 0 PASS/OK; 1 FAIL; 2 uso/lectura/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';

export const VERIFY_KIND = 'stage11-slo-error-budget-verify';
export const ALERTS_KIND = 'stage11-slo-error-budget-alerts';
export const BUDGET_STATE_KIND = 'stage11-error-budget-state';
export const DEFAULT_CONFIG_PATH = 'config/slo-error-budget.json';
export const DEFAULT_VERIFY_OUT_PATH = 'stage11-reports/slo-error-budget.json';
export const DEFAULT_ALERTS_OUT_PATH =
  'stage11-reports/slo-error-budget-alerts.json';
export const DEFAULT_BUDGET_STATE_OUT_PATH =
  'stage11-reports/error-budget-state.json';
export const PIPELINE_MARK = 'cd-stage11-slo-error-budget [BLOCKING] (exists)';
export const SLO_TARGET = 0.999;
export const DEFAULT_WINDOW_DAYS = 28;
export const BURN_RATE_SPECS = [
  {
    name: 'SloErrorBudgetBurnRate14x',
    burnRate: 14.4,
    longWindow: '1h',
    shortWindow: '5m',
    budgetPercent: 2,
    errorRatioThreshold: 0.0144,
    action: 'page',
  },
  {
    name: 'SloErrorBudgetBurnRate6x',
    burnRate: 6,
    longWindow: '6h',
    shortWindow: '30m',
    budgetPercent: 5,
    errorRatioThreshold: 0.006,
    action: 'page',
  },
  {
    name: 'SloErrorBudgetBurnRate1x',
    burnRate: 1,
    longWindow: '3d',
    shortWindow: '6h',
    budgetPercent: 10,
    errorRatioThreshold: 0.001,
    action: 'ticket',
  },
];
export const FREEZE_THRESHOLD_PERCENT = 100;
export const POSTMORTEM_THRESHOLD_PERCENT_OF_BUDGET = 20;
export const EXEMPTIONS = ['P0', 'security'];
export const REQUIRED_MARKERS = ['smoke', 'load', 'pentest'];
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
  if (config.change !== 'cd-stage11-slo-error-budget') {
    errors.push('change must be cd-stage11-slo-error-budget');
  }
  if (config.verdict !== 'BLOCKING') {
    errors.push('verdict must be BLOCKING');
  }
  if (!nonEmptyString(config.owner)) {
    errors.push('owner is required');
  }
  const slo = config.slo;
  if (!isObject(slo)) {
    errors.push('slo is required');
  } else {
    if (slo.target !== SLO_TARGET) {
      errors.push(`slo.target must be ${SLO_TARGET}`);
    }
    if (
      typeof slo.windowDays !== 'number' ||
      slo.windowDays < 28 ||
      slo.windowDays > 30
    ) {
      errors.push('slo.windowDays must be between 28 and 30');
    }
    if (!nonEmptyString(slo.name)) errors.push('slo.name is required');
    const sli = slo.sli;
    if (!isObject(sli)) {
      errors.push('slo.sli is required');
    } else {
      const availability = sli.availability;
      if (!isObject(availability)) {
        errors.push('slo.sli.availability is required');
      } else {
        if (!nonEmptyString(availability.description)) {
          errors.push('slo.sli.availability.description is required');
        }
        if (
          !String(availability.goodQuery || '').includes(
            'traffic_marker="user"'
          ) ||
          !String(availability.totalQuery || '').includes(
            'traffic_marker="user"'
          ) ||
          !String(availability.exclusionFilter || '').includes(
            'traffic_marker="user"'
          )
        ) {
          errors.push(
            'availability SLI queries must exclude marked traffic with traffic_marker="user"'
          );
        }
      }
      const latency = sli.latency;
      if (!isObject(latency)) {
        errors.push('slo.sli.latency is required');
      } else {
        if (!nonEmptyString(latency.description)) {
          errors.push('slo.sli.latency.description is required');
        }
        if (!String(latency.expr || '').includes('traffic_marker="user"')) {
          errors.push(
            'latency SLI query must exclude marked traffic with traffic_marker="user"'
          );
        }
        if (
          typeof latency.thresholdMs !== 'number' ||
          !Number.isFinite(latency.thresholdMs) ||
          latency.thresholdMs <= 0
        ) {
          errors.push('slo.sli.latency.thresholdMs must be > 0');
        }
      }
    }
  }
  const alerts = config.burnRateAlerts;
  if (!Array.isArray(alerts) || alerts.length !== BURN_RATE_SPECS.length) {
    errors.push(
      `burnRateAlerts must define ${BURN_RATE_SPECS.length} multi-window burn-rate rules`
    );
  } else {
    BURN_RATE_SPECS.forEach((spec, index) => {
      const alert = alerts[index];
      if (!isObject(alert)) {
        errors.push(`burnRateAlerts[${index}] must be an object`);
        return;
      }
      if (alert.name !== spec.name) {
        errors.push(`burnRateAlerts[${index}].name must be ${spec.name}`);
      }
      if (alert.burnRate !== spec.burnRate) {
        errors.push(
          `burnRateAlerts[${index}].burnRate must be ${spec.burnRate}x`
        );
      }
      if (
        alert.longWindow !== spec.longWindow ||
        alert.shortWindow !== spec.shortWindow
      ) {
        errors.push(
          `burnRateAlerts[${index}] windows must be ${spec.longWindow}/${spec.shortWindow}`
        );
      }
      if (alert.budgetPercent !== spec.budgetPercent) {
        errors.push(
          `burnRateAlerts[${index}].budgetPercent must be ${spec.budgetPercent}`
        );
      }
      if (alert.errorRatioThreshold !== spec.errorRatioThreshold) {
        errors.push(
          `burnRateAlerts[${index}].errorRatioThreshold must be ${spec.errorRatioThreshold}`
        );
      }
      if (alert.action !== spec.action) {
        errors.push(`burnRateAlerts[${index}].action must be ${spec.action}`);
      }
      if (!nonEmptyString(alert.severity)) {
        errors.push(`burnRateAlerts[${index}].severity is required`);
      }
      if (!nonEmptyString(alert.runbook)) {
        errors.push(`burnRateAlerts[${index}].runbook is required`);
      }
    });
  }
  const exclusion = config.trafficExclusion;
  if (!isObject(exclusion)) {
    errors.push('trafficExclusion is required');
  } else {
    if (exclusion.adr !== 'ADR-002') {
      errors.push('trafficExclusion.adr must be ADR-002');
    }
    if (exclusion.metricLabel !== 'traffic_marker') {
      errors.push('trafficExclusion.metricLabel must be traffic_marker');
    }
    if (exclusion.userValue !== 'user') {
      errors.push('trafficExclusion.userValue must be user');
    }
    if (exclusion.excludedFromSli !== true) {
      errors.push('trafficExclusion.excludedFromSli must be true');
    }
    const markers = exclusion.markers;
    if (!isObject(markers)) {
      errors.push('trafficExclusion.markers is required');
    } else {
      for (const marker of REQUIRED_MARKERS) {
        const def = markers[marker];
        if (
          !isObject(def) ||
          !nonEmptyString(def.header) ||
          !nonEmptyString(def.value) ||
          !nonEmptyString(def.userAgent)
        ) {
          errors.push(
            `trafficExclusion.markers.${marker} must define header, value and userAgent`
          );
        }
      }
      const smoke = markers.smoke;
      if (
        smoke &&
        (smoke.header !== 'X-Smoke-Prod' ||
          smoke.value !== 'true' ||
          smoke.userAgent !== 'project-one-smoke-prod/1.0')
      ) {
        errors.push(
          'trafficExclusion.markers.smoke must match the Stage 10 marker (X-Smoke-Prod/true/project-one-smoke-prod/1.0)'
        );
      }
    }
  }
  const policy = config.errorBudgetPolicy;
  if (!isObject(policy)) {
    errors.push('errorBudgetPolicy is required');
  } else {
    if (policy.windowDays !== 28) {
      errors.push('errorBudgetPolicy.windowDays must be 28 (4 weeks)');
    }
    if (policy.freezeThresholdPercent !== FREEZE_THRESHOLD_PERCENT) {
      errors.push(
        `errorBudgetPolicy.freezeThresholdPercent must be ${FREEZE_THRESHOLD_PERCENT}`
      );
    }
    if (
      policy.postmortemThresholdPercentOfBudget !==
      POSTMORTEM_THRESHOLD_PERCENT_OF_BUDGET
    ) {
      errors.push(
        `errorBudgetPolicy.postmortemThresholdPercentOfBudget must be ${POSTMORTEM_THRESHOLD_PERCENT_OF_BUDGET}`
      );
    }
    if (
      !Array.isArray(policy.exemptions) ||
      !EXEMPTIONS.every((entry) => policy.exemptions.includes(entry))
    ) {
      errors.push('errorBudgetPolicy.exemptions must include P0 and security');
    }
    if (policy.stateKind !== BUDGET_STATE_KIND) {
      errors.push(`errorBudgetPolicy.stateKind must be ${BUDGET_STATE_KIND}`);
    }
    if (!nonEmptyString(policy.statePath)) {
      errors.push('errorBudgetPolicy.statePath is required');
    }
    const gate = policy.stage9Gate;
    if (!isObject(gate)) {
      errors.push('errorBudgetPolicy.stage9Gate is required');
    } else {
      if (gate.script !== 'scripts/ci/stage9-governance-gate.mjs') {
        errors.push(
          'errorBudgetPolicy.stage9Gate.script must be scripts/ci/stage9-governance-gate.mjs'
        );
      }
      if (gate.flag !== '--error-budget-state') {
        errors.push(
          'errorBudgetPolicy.stage9Gate.flag must be --error-budget-state'
        );
      }
      if (gate.envVar !== 'STAGE9_ERROR_BUDGET_STATE_PATH') {
        errors.push(
          'errorBudgetPolicy.stage9Gate.envVar must be STAGE9_ERROR_BUDGET_STATE_PATH'
        );
      }
      if (!nonEmptyString(gate.defaultPath)) {
        errors.push('errorBudgetPolicy.stage9Gate.defaultPath is required');
      }
      if (
        typeof gate.maxStateAgeHours !== 'number' ||
        gate.maxStateAgeHours <= 0
      ) {
        errors.push(
          'errorBudgetPolicy.stage9Gate.maxStateAgeHours must be positive'
        );
      }
    }
  }
  const lowTraffic = config.lowTrafficGuidance;
  if (!isObject(lowTraffic) || !Array.isArray(lowTraffic.perService)) {
    errors.push('lowTrafficGuidance.perService is required');
  } else {
    if (lowTraffic.perService.length === 0) {
      errors.push('lowTrafficGuidance.perService must not be empty');
    }
    for (const entry of lowTraffic.perService) {
      if (
        !isObject(entry) ||
        !nonEmptyString(entry.service) ||
        typeof entry.absoluteErrorThreshold !== 'number' ||
        entry.absoluteErrorThreshold <= 0 ||
        !nonEmptyString(entry.absoluteWindow) ||
        !Array.isArray(entry.longerWindows) ||
        entry.longerWindows.length < 2
      ) {
        errors.push(
          'lowTrafficGuidance.perService entries need service, absoluteErrorThreshold, absoluteWindow and >=2 longerWindows'
        );
      }
    }
    if (
      !lowTraffic.perService.some(
        (entry) => isObject(entry) && entry.service === 'api'
      )
    ) {
      errors.push('lowTrafficGuidance.perService must cover service api');
    }
  }
  if (!nonEmptyString(config.rulesFile)) {
    errors.push('rulesFile is required');
  }
  if (config.ruleGroup !== 'stage11-slo') {
    errors.push('ruleGroup must be stage11-slo');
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
  const workflow = config.workflow;
  if (
    !isObject(workflow) ||
    workflow.workflowPath !== '.github/workflows/deploy.yml' ||
    !nonEmptyString(workflow.job) ||
    !nonEmptyString(workflow.artifact) ||
    workflow.retentionDays !== 90
  ) {
    errors.push(
      'workflow must define deploy.yml path, job, artifact and 90-day retention'
    );
  }
  const agg = config.aggregatorRegistration;
  if (
    !isObject(agg) ||
    agg.mode !== 'stage11-monitoring' ||
    agg.root !== 'stage11-complete' ||
    agg.job !== 'cd-stage11-slo-error-budget' ||
    agg.owner !== 'ci-stage11-aggregator-topology'
  ) {
    errors.push(
      'aggregatorRegistration must be stage11-monitoring / stage11-complete for cd-stage11-slo-error-budget'
    );
  }
  return errors;
}

function windowStats(window, label, errors) {
  if (!isObject(window)) {
    errors.push(`window ${label} is missing`);
    return null;
  }
  const fields = [
    'totalRequests',
    'totalErrors',
    'markedRequests',
    'markedErrors',
  ];
  for (const field of fields) {
    const value = window[field];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      errors.push(`window ${label}.${field} must be a non-negative number`);
      return null;
    }
  }
  if (window.markedRequests > window.totalRequests) {
    errors.push(`window ${label}.markedRequests cannot exceed totalRequests`);
    return null;
  }
  if (window.totalErrors > window.totalRequests) {
    errors.push(`window ${label}.totalErrors cannot exceed totalRequests`);
    return null;
  }
  if (window.markedErrors > window.markedRequests) {
    errors.push(`window ${label}.markedErrors cannot exceed markedRequests`);
    return null;
  }
  if (window.markedErrors > window.totalErrors) {
    errors.push(`window ${label}.markedErrors cannot exceed totalErrors`);
    return null;
  }
  const userRequests = window.totalRequests - window.markedRequests;
  const userErrors = window.totalErrors - window.markedErrors;
  const errorRatio = userRequests > 0 ? userErrors / userRequests : 0;
  return { userRequests, userErrors, errorRatio };
}

export function evaluateBurnRateAlerts({
  config,
  input,
  now = new Date(),
} = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  const errors = [];
  if (!nowDate) errors.push('now must be a valid date');
  if (!isObject(input)) errors.push('input must be an object');
  const windows = isObject(input?.windows) ? input.windows : {};
  const alerts = [];
  const specs = Array.isArray(config?.burnRateAlerts)
    ? config.burnRateAlerts
    : [];
  for (const spec of specs) {
    const longLabel = spec.longWindow;
    const shortLabel = spec.shortWindow;
    const long = windowStats(windows[longLabel], longLabel, errors);
    const short = windowStats(windows[shortLabel], shortLabel, errors);
    if (!long || !short) continue;
    const threshold =
      typeof spec.errorRatioThreshold === 'number'
        ? spec.errorRatioThreshold
        : spec.burnRate * (1 - (config?.slo?.target ?? SLO_TARGET));
    const longFiring = long.errorRatio > threshold;
    const shortFiring = short.errorRatio > threshold;
    alerts.push({
      name: spec.name,
      burnRate: spec.burnRate,
      action: spec.action,
      severity: spec.severity,
      longWindow: {
        window: longLabel,
        errorRatio: round2(long.errorRatio * 10000) / 10000,
        threshold,
        firing: longFiring,
      },
      shortWindow: {
        window: shortLabel,
        errorRatio: round2(short.errorRatio * 10000) / 10000,
        threshold,
        firing: shortFiring,
      },
      firing: longFiring && shortFiring,
      excludedMarkedTraffic: true,
    });
  }
  const fired = alerts
    .filter((alert) => alert.firing)
    .map((alert) => alert.name);
  return {
    kind: ALERTS_KIND,
    change: 'cd-stage11-slo-error-budget',
    generatedAt: nowDate ? nowDate.toISOString() : null,
    service: nonEmptyString(input?.service) ? input.service : 'api',
    alerts,
    fired,
    errors,
  };
}

export function evaluateBudgetState({ config, input, now = new Date() } = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  const errors = [];
  if (!nowDate) errors.push('now must be a valid date');
  if (!isObject(input)) errors.push('input must be an object');
  const policy = isObject(config?.errorBudgetPolicy)
    ? config.errorBudgetPolicy
    : {};
  const windowDays = policy.windowDays ?? DEFAULT_WINDOW_DAYS;
  const target = config?.slo?.target ?? SLO_TARGET;
  let windowEnd = nowDate;
  let windowStart = nowDate
    ? new Date(nowDate.getTime() - windowDays * DAY_MS)
    : null;
  if (
    input &&
    (input.windowStart !== undefined || input.windowEnd !== undefined)
  ) {
    const start = parseDate(input.windowStart);
    const end = parseDate(input.windowEnd);
    if (!start || !end || start.getTime() >= end.getTime()) {
      errors.push(
        'windowStart and windowEnd must be valid ISO dates (start < end)'
      );
    } else {
      const days = Math.round((end.getTime() - start.getTime()) / DAY_MS);
      if (days < 28 || days > 30) {
        errors.push('windowStart..windowEnd must cover 28-30 days');
      }
      windowStart = start;
      windowEnd = end;
    }
  }
  const totalMinutes = windowDays * 24 * 60;
  const errorBudgetMinutes = totalMinutes * (1 - target);
  const badMinutes = input?.badMinutes;
  if (
    typeof badMinutes !== 'number' ||
    !Number.isFinite(badMinutes) ||
    badMinutes < 0 ||
    badMinutes > totalMinutes
  ) {
    errors.push(
      'badMinutes must be a number between 0 and total window minutes'
    );
  }
  const incidentsInput = Array.isArray(input?.incidents) ? input.incidents : [];
  const incidents = [];
  for (const incident of incidentsInput) {
    if (
      !isObject(incident) ||
      !nonEmptyString(incident.id) ||
      typeof incident.badMinutes !== 'number' ||
      !Number.isFinite(incident.badMinutes) ||
      incident.badMinutes < 0
    ) {
      errors.push('each incident needs id and non-negative badMinutes');
      continue;
    }
    const budgetPercent =
      errorBudgetMinutes > 0
        ? (incident.badMinutes / errorBudgetMinutes) * 100
        : 0;
    const completedDate = incident.postmortemCompletedAt
      ? parseDate(incident.postmortemCompletedAt)
      : null;
    if (incident.postmortemCompletedAt && !completedDate) {
      errors.push(`incident ${incident.id} postmortemCompletedAt is invalid`);
    }
    incidents.push({
      id: incident.id,
      badMinutes: incident.badMinutes,
      budgetPercent: round2(budgetPercent),
      postmortemRequired:
        budgetPercent > POSTMORTEM_THRESHOLD_PERCENT_OF_BUDGET,
      postmortemCompleted: Boolean(completedDate),
      postmortemCompletedAt: completedDate ? completedDate.toISOString() : null,
    });
  }
  const budgetConsumedPercent =
    errorBudgetMinutes > 0 && typeof badMinutes === 'number'
      ? round2((badMinutes / errorBudgetMinutes) * 100)
      : 0;
  const exhausted =
    budgetConsumedPercent >
    (policy.freezeThresholdPercent ?? FREEZE_THRESHOLD_PERCENT);
  const postmortemMandated = incidents.some(
    (incident) => incident.postmortemRequired
  );
  const requiredPostmortemPending = incidents.some(
    (incident) => incident.postmortemRequired && !incident.postmortemCompleted
  );
  const state = {
    kind: BUDGET_STATE_KIND,
    change: 'cd-stage11-slo-error-budget',
    generatedAt: nowDate ? nowDate.toISOString() : null,
    owner: config?.owner ?? null,
    slo: { target, windowDays },
    windowDays,
    windowStart: windowStart ? windowStart.toISOString() : null,
    windowEnd: windowEnd ? windowEnd.toISOString() : null,
    totalMinutes,
    errorBudgetMinutes: round2(errorBudgetMinutes),
    badMinutes: typeof badMinutes === 'number' ? badMinutes : null,
    budgetConsumedPercent,
    exhausted,
    freeze: {
      active: exhausted,
      reason: exhausted ? 'error-budget-exhausted' : null,
      exemptions: Array.isArray(policy.exemptions)
        ? policy.exemptions
        : EXEMPTIONS,
    },
    incidents,
    postmortemMandated,
    requiredPostmortemPending,
    status: exhausted ? 'EXHAUSTED' : 'OK',
    errors,
  };
  return state;
}

function checkAlertRules({ config, rulesText, errors, checks }) {
  if (!rulesText) {
    errors.push(`alert rules file missing: ${config?.rulesFile}`);
    return;
  }
  let doc;
  try {
    doc = parseYaml(rulesText);
  } catch {
    errors.push('alert rules file is not valid YAML');
    return;
  }
  const groups = Array.isArray(doc?.groups) ? doc.groups : [];
  const baseline = groups.find((group) => group?.name === 'stage11-baseline');
  const baselineRules = Array.isArray(baseline?.rules)
    ? baseline.rules.map((rule) => rule?.alert)
    : [];
  if (
    !baselineRules.includes('Stage8HighLatencyP95') ||
    !baselineRules.includes('Stage8HighErrorRate')
  ) {
    errors.push(
      'alert rules must keep Stage8HighLatencyP95 and Stage8HighErrorRate'
    );
  }
  const group = groups.find((entry) => entry?.name === config?.ruleGroup);
  if (!group || !Array.isArray(group.rules)) {
    errors.push(`alert rules must define group ${config?.ruleGroup}`);
    return;
  }
  const byName = new Map(group.rules.map((rule) => [rule?.alert, rule]));
  for (const spec of BURN_RATE_SPECS) {
    const rule = byName.get(spec.name);
    if (!rule) {
      errors.push(`burn-rate rule ${spec.name} is missing`);
      continue;
    }
    const expr = String(rule.expr || '');
    if (!expr.includes('traffic_marker="user"')) {
      errors.push(
        `rule ${spec.name} must exclude marked traffic with traffic_marker="user"`
      );
    }
    if (
      !expr.includes(`[${spec.longWindow}]`) ||
      !expr.includes(`[${spec.shortWindow}]`)
    ) {
      errors.push(
        `rule ${spec.name} must use ${spec.longWindow}/${spec.shortWindow} windows`
      );
    }
    if (!expr.includes(String(spec.errorRatioThreshold))) {
      errors.push(
        `rule ${spec.name} must use threshold ${spec.errorRatioThreshold} (${spec.burnRate}x)`
      );
    }
    if (!/status_code=~"5\.\."/.test(expr)) {
      errors.push(`rule ${spec.name} must count 5xx errors`);
    }
    if (rule.labels?.action !== spec.action) {
      errors.push(`rule ${spec.name} action must be ${spec.action}`);
    }
    if (!nonEmptyString(rule.labels?.severity)) {
      errors.push(`rule ${spec.name} must set a severity label`);
    }
    if (rule.annotations?.runbook !== 'docs/runbooks/incidents/burn-rate.md') {
      errors.push(
        `rule ${spec.name} runbook must be docs/runbooks/incidents/burn-rate.md`
      );
    }
  }
  checks.burnRateRules = errors.length === 0;
}

function checkTrafficExclusion({ config, root, overrides, errors, checks }) {
  const metricsText =
    readText(root, 'apps/server/src/socket/monitor/metrics.ts', overrides) ??
    '';
  const telemetryText =
    readText(root, 'apps/server/src/config/telemetry.ts', overrides) ?? '';
  const smokeText =
    readText(root, 'scripts/ci/stage10-production-smoke.mjs', overrides) ?? '';
  const failures = [];
  if (
    !metricsText.includes('http_requests_total') ||
    !metricsText.includes('http_request_duration_ms') ||
    !metricsText.includes('traffic_marker')
  ) {
    failures.push(
      'HTTP metrics must expose a traffic_marker label for SLI exclusion'
    );
  }
  const lowerTelemetry = telemetryText.toLowerCase();
  if (
    !telemetryText.includes('classifyTrafficMarker') ||
    !lowerTelemetry.includes('x-smoke-prod') ||
    !lowerTelemetry.includes('project-one-smoke-prod/')
  ) {
    failures.push(
      'telemetry middleware must classify X-Smoke-Prod / project-one-smoke-prod markers'
    );
  }
  if (
    !smokeText.includes('X-Smoke-Prod') ||
    !smokeText.includes('project-one-smoke-prod/1.0')
  ) {
    failures.push(
      'Stage 10 smoke marker (X-Smoke-Prod / project-one-smoke-prod/1.0) must match'
    );
  }
  for (const marker of REQUIRED_MARKERS) {
    const def = config?.trafficExclusion?.markers?.[marker];
    if (!def?.header || !def?.userAgent) {
      failures.push(`missing marker definition for ${marker}`);
    } else {
      const uaPrefix = def.userAgent.toLowerCase().replace(/\/[^/]*$/, '/');
      if (!lowerTelemetry.includes(uaPrefix)) {
        failures.push(
          `telemetry must recognize ${marker} marker User-Agent ${def.userAgent}`
        );
      }
    }
  }
  errors.push(...failures);
  checks.trafficExclusion = failures.length === 0;
}

export function verifySloErrorBudget({
  config,
  root = process.cwd(),
  now = new Date(),
  overrides = {},
} = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return {
      kind: VERIFY_KIND,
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

  const rulesText = readText(root, config?.rulesFile ?? '', overrides);
  checkAlertRules({ config, rulesText, errors, checks });

  checkTrafficExclusion({ config, root, overrides, errors, checks });

  const baselineText = readText(
    root,
    'e2e/performance/baseline.json',
    overrides
  );
  let baselineOk = false;
  if (baselineText) {
    try {
      const baseline = JSON.parse(baselineText);
      baselineOk =
        baseline?.thresholds?.p95Ms === config?.slo?.sli?.latency?.thresholdMs;
    } catch {
      baselineOk = false;
    }
  }
  checks.baseline = baselineOk;
  if (!baselineOk) {
    errors.push(
      'latency SLI threshold must match e2e/performance/baseline.json thresholds.p95Ms'
    );
  }

  const gateText =
    readText(root, 'scripts/ci/stage9-governance-gate.mjs', overrides) ?? '';
  const deployText =
    readText(root, '.github/workflows/deploy.yml', overrides) ?? '';
  const flag =
    config?.errorBudgetPolicy?.stage9Gate?.flag ?? '--error-budget-state';
  const envVar =
    config?.errorBudgetPolicy?.stage9Gate?.envVar ??
    'STAGE9_ERROR_BUDGET_STATE_PATH';
  const defaultPath =
    config?.errorBudgetPolicy?.stage9Gate?.defaultPath ??
    'stage9-evidence/error-budget-state.json';
  const stage9Ok =
    gateText.includes('evaluateErrorBudgetGate') &&
    gateText.includes(flag) &&
    gateText.includes(BUDGET_STATE_KIND) &&
    deployText.includes(flag) &&
    deployText.includes(envVar) &&
    deployText.includes(defaultPath);
  checks.stage9Wiring = stage9Ok;
  if (!stage9Ok) {
    errors.push(
      'Stage 9 gate and deploy.yml must consume the error-budget-state artifact via --error-budget-state'
    );
  }

  const docText = readText(root, config?.docs?.doc ?? '', overrides) ?? '';
  const lowTrafficConfig = config?.lowTrafficGuidance?.perService ?? [];
  const lowTrafficOk =
    Array.isArray(lowTrafficConfig) &&
    lowTrafficConfig.length > 0 &&
    /absolute|conteo absoluto|conteos absolutos/i.test(docText) &&
    /longer windows|ventanas m[aá]s largas/i.test(docText) &&
    lowTrafficConfig.every(
      (entry) =>
        nonEmptyString(entry?.service) &&
        new RegExp(`\\b${entry.service}\\b`, 'i').test(docText)
    );
  checks.lowTraffic = lowTrafficOk;
  if (!lowTrafficOk) {
    errors.push(
      'low-traffic guidance must document per-service absolute counts and longer windows'
    );
  }

  let deployDoc = null;
  try {
    deployDoc = parseYaml(deployText);
  } catch {
    deployDoc = null;
  }
  const job = deployDoc?.jobs?.[config?.workflow?.job];
  let workflowOk = false;
  if (isObject(job)) {
    const steps = Array.isArray(job.steps) ? job.steps : [];
    const runText = steps.map((step) => String(step?.run || '')).join('\n');
    const upload = steps.find(
      (step) =>
        String(step?.uses || '').startsWith('actions/upload-artifact@') &&
        String(step?.with?.name || '').includes(
          'evidence-stage11-slo-error-budget-${{ github.run_id }}'
        )
    );
    workflowOk = Boolean(
      String(job.if || '').includes('success()') &&
      runText.includes('slo-error-budget.mjs verify') &&
      runText.includes('slo-error-budget.mjs alerts') &&
      runText.includes('slo-error-budget.mjs budget-state') &&
      runText.includes('config/slo-error-budget.json') &&
      upload &&
      upload.if === 'always()' &&
      upload.with?.['retention-days'] === 90
    );
  }
  checks.workflow = workflowOk;
  if (!workflowOk) {
    errors.push(
      'deploy.yml must define cd-stage11-slo-error-budget (verify/alerts/budget-state + evidence 90d)'
    );
  }

  const docOk = Boolean(
    docText &&
    /SLI/i.test(docText) &&
    /99\.9%/.test(docText) &&
    /owner/i.test(docText) &&
    /14\.4/.test(docText) &&
    /\b6[×x]/.test(docText) &&
    /\b1[×x]/.test(docText) &&
    /1h\/5m/.test(docText) &&
    /6h\/30m/.test(docText) &&
    /3d\/6h/.test(docText) &&
    /page/i.test(docText) &&
    /ticket/i.test(docText) &&
    /freeze|congel/i.test(docText) &&
    /P0/.test(docText) &&
    /security|seguridad/i.test(docText) &&
    /20%/.test(docText) &&
    /postmortem/i.test(docText) &&
    /X-Smoke-Prod/.test(docText) &&
    /project-one-smoke-prod\/1\.0/.test(docText) &&
    /load/i.test(docText) &&
    /pentest/i.test(docText) &&
    /traffic_marker/.test(docText) &&
    /low-traffic|low traffic|poco tr[aá]fico|tr[aá]fico bajo/i.test(docText) &&
    /stage11-error-budget-state|budget-state|error-budget-state/.test(
      docText
    ) &&
    /BLOCKING/.test(docText) &&
    /stage11-monitoring/.test(docText) &&
    /unverified|no se ejecut|pendiente/i.test(docText)
  );
  checks.documentation = docOk;
  if (!docOk) {
    errors.push(
      'doc must document SLI/SLO/owner, burn-rate rules/windows/actions, freeze/P0/security, postmortem 20%, traffic markers, low-traffic guidance, budget-state and staging status'
    );
  }

  const traceText =
    readText(root, config?.docs?.traceability ?? '', overrides) ?? '';
  checks.traceability = Boolean(
    traceText.includes('cd-stage11-slo-error-budget') &&
    traceText.includes('config/slo-error-budget.json')
  );
  if (!checks.traceability) {
    errors.push(
      'traceability must reference cd-stage11-slo-error-budget and config/slo-error-budget.json'
    );
  }
  const pipelineText =
    readText(root, 'docs/ci-cd/ci-cd-pipeline-empresarial.md', overrides) ?? '';
  checks.pipeline = pipelineText.includes(PIPELINE_MARK);
  if (!checks.pipeline) {
    errors.push(`pipeline doc must mark ${PIPELINE_MARK}`);
  }
  const uniqueErrors = [...new Set(errors)];
  return {
    kind: VERIFY_KIND,
    change: 'cd-stage11-slo-error-budget',
    generatedAt: nowDate.toISOString(),
    verdict: uniqueErrors.length === 0 ? 'PASS' : 'FAIL',
    checks,
    errors: uniqueErrors,
  };
}

function runVerify(args, nowDate) {
  const configPath = args.config || DEFAULT_CONFIG_PATH;
  let config;
  try {
    config = readJson(configPath, 'config');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const report = verifySloErrorBudget({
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
    `SLO/error budget verify ${report.verdict} (${report.errors.length} error(s))`
  );
  return report.verdict === 'PASS' ? 0 : 1;
}

function runAlerts(args, nowDate) {
  if (!nonEmptyString(args.input)) {
    console.error(
      'Usage: slo-error-budget.mjs alerts --input <json> [--config path] [--now ISO] [--out path]'
    );
    return 2;
  }
  let config;
  let input;
  try {
    config = readJson(args.config || DEFAULT_CONFIG_PATH, 'config');
    input = readJson(args.input, 'input');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const report = evaluateBurnRateAlerts({ config, input, now: nowDate });
  try {
    writeJson(args.out || DEFAULT_ALERTS_OUT_PATH, report);
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  console.log(
    `Burn-rate alerts: ${report.fired.length} firing (${report.fired.join(', ') || 'none'})`
  );
  return report.errors.length === 0 ? 0 : 1;
}

function runBudgetState(args, nowDate) {
  if (!nonEmptyString(args.input)) {
    console.error(
      'Usage: slo-error-budget.mjs budget-state --input <json> [--config path] [--now ISO] [--out path]'
    );
    return 2;
  }
  let config;
  let input;
  try {
    config = readJson(args.config || DEFAULT_CONFIG_PATH, 'config');
    input = readJson(args.input, 'input');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const state = evaluateBudgetState({ config, input, now: nowDate });
  try {
    writeJson(args.out || DEFAULT_BUDGET_STATE_OUT_PATH, state);
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  console.log(
    `Error budget state: ${state.status} (${state.budgetConsumedPercent}% consumed)`
  );
  return state.errors.length === 0 ? 0 : 1;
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
  if (subcommand === 'alerts') return runAlerts(args, nowDate);
  if (subcommand === 'budget-state') return runBudgetState(args, nowDate);
  console.error(
    'Usage: slo-error-budget.mjs <verify|alerts|budget-state> [options]'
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
