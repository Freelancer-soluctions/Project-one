#!/usr/bin/env node

// ============================================================================
// observability-stack.mjs — Observability stack de Stage 11 (metrics/logs/traces)
// Change `cd-stage11-observability-stack` (BLOCKING desde dia 1).
// ============================================================================
// Subcomandos:
//   verify [--config config/observability-stack.json] [--baseline e2e/performance/baseline.json]
//          [--now ISO] [--out stage11-reports/observability-stack-report.json]
//     Valida configuracion (hosting self-host, retencion >= 30d y 80-85% disco,
//     formula de sizing, dashboards, alertas del baseline Stage 8, instrumentacion
//     server/client fail-closed, rollback y registro del agregador) y el cableado
//     real del repo (Terraform, deploy/observability, server, client, docs,
//     deploy.yml y marca en la pipeline).
//   sizing --seconds N --samples-per-second N [--bytes-per-sample 1|2] [--out]
//     Calcula el almacenamiento con la formula seconds × samples/s × 1-2 bytes/sample.
//   rollback [--config ...] [--now ISO] [--out]
//     Emite el plan de rollback (revertir flags de retencion en staging).
//
// Exit: 0 PASS/OK; 1 FAIL; 2 uso/lectura/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';

export const REPORT_KIND = 'stage11-observability-stack';
export const SIZING_KIND = 'stage11-observability-stack-sizing';
export const ROLLBACK_KIND = 'stage11-observability-stack-rollback';
export const DEFAULT_CONFIG_PATH = 'config/observability-stack.json';
export const DEFAULT_BASELINE_PATH = 'e2e/performance/baseline.json';
export const DEFAULT_OUT_PATH =
  'stage11-reports/observability-stack-report.json';
export const DEFAULT_SIZING_OUT_PATH =
  'stage11-reports/observability-stack-sizing.json';
export const DEFAULT_ROLLBACK_OUT_PATH =
  'stage11-reports/observability-stack-rollback.json';
export const MIN_RETENTION_DAYS = 30;
export const MIN_RETENTION_SIZE_PERCENT = 80;
export const MAX_RETENTION_SIZE_PERCENT = 85;
export const SIZING_FORMULA = 'seconds × samples/s × 1-2 bytes/sample';
export const BYTES_PER_SAMPLE_MIN = 1;
export const BYTES_PER_SAMPLE_MAX = 2;
export const REQUIRED_ALERT_RULES = [
  'Stage8HighLatencyP95',
  'Stage8HighErrorRate',
];
export const STAGE11_AGGREGATOR_REGISTRATION = {
  mode: 'stage11-monitoring',
  root: 'stage11-complete',
  job: 'cd-stage11-observability-stack',
  owner: 'ci-stage11-aggregator-topology',
};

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

function isPositiveNumber(value) {
  return Number.isFinite(value) && value > 0;
}

function readJson(filePath, label) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read ${label} ${filePath}: ${error.message}`);
  }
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

function writeJson(outPath, report) {
  if (!outPath) return;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
}

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function parseRetentionDays(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d+)d$/.exec(value.trim());
  if (!match) return null;
  const days = Number(match[1]);
  return Number.isInteger(days) && days > 0 ? days : null;
}

function sameRegistration(value) {
  return (
    value &&
    typeof value === 'object' &&
    value.mode === STAGE11_AGGREGATOR_REGISTRATION.mode &&
    value.root === STAGE11_AGGREGATOR_REGISTRATION.root &&
    value.job === STAGE11_AGGREGATOR_REGISTRATION.job &&
    value.owner === STAGE11_AGGREGATOR_REGISTRATION.owner
  );
}

export function validateConfig(config) {
  const errors = [];
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return ['config must be an object'];
  }
  if (config.change !== 'cd-stage11-observability-stack') {
    errors.push('change must be cd-stage11-observability-stack');
  }
  if (config.verdict !== 'BLOCKING') {
    errors.push('verdict must be BLOCKING');
  }
  const hosting = config.hosting;
  if (!hosting || typeof hosting !== 'object') {
    errors.push('hosting is required');
  } else {
    if (hosting.decision !== 'self-host') {
      errors.push('hosting.decision must be self-host (ADR-002)');
    }
    if (hosting.status !== 'recorded-in-design-md') {
      errors.push('hosting.status must be recorded-in-design-md');
    }
    if (
      !nonEmptyString(hosting.computeTarget) ||
      !/ecs|ec2/i.test(hosting.computeTarget)
    ) {
      errors.push('hosting.computeTarget must name ECS or EC2 (ADR-004)');
    }
    const free = hosting.grafanaCloudFree;
    if (!free || typeof free !== 'object') {
      errors.push('hosting.grafanaCloudFree is required');
    } else {
      if (free.series !== 10000) {
        errors.push('hosting.grafanaCloudFree.series must be 10000');
      }
      if (free.logsTracesGb !== 50) {
        errors.push('hosting.grafanaCloudFree.logsTracesGb must be 50');
      }
      if (free.retentionDays !== 14) {
        errors.push('hosting.grafanaCloudFree.retentionDays must be 14');
      }
      if (
        !nonEmptyString(free.constraint) ||
        !/14d.*30d/i.test(free.constraint)
      ) {
        errors.push(
          'hosting.grafanaCloudFree.constraint must record 14d < 30d SLO window'
        );
      }
      if (!nonEmptyString(free.allowedOnlyIf)) {
        errors.push('hosting.grafanaCloudFree.allowedOnlyIf is required');
      }
    }
    const pro = hosting.grafanaCloudPro;
    if (!pro || typeof pro !== 'object') {
      errors.push('hosting.grafanaCloudPro is required');
    } else if (
      !nonEmptyString(pro.status) ||
      !/deferred|budget/i.test(pro.status)
    ) {
      errors.push(
        'hosting.grafanaCloudPro.status must be deferred pending budget'
      );
    }
    if (!nonEmptyString(hosting.openQuestion)) {
      errors.push('hosting.openQuestion is required');
    }
  }
  if (!Number.isFinite(config.sloWindowDays) || config.sloWindowDays < 28) {
    errors.push('sloWindowDays must be >= 28');
  }
  const retention = config.retention;
  if (!retention || typeof retention !== 'object') {
    errors.push('retention is required');
  } else {
    const days = parseRetentionDays(retention.time);
    if (days === null || days < MIN_RETENTION_DAYS) {
      errors.push(`retention.time must be >= ${MIN_RETENTION_DAYS}d`);
    }
    if (retention.minTimeDays !== MIN_RETENTION_DAYS) {
      errors.push(`retention.minTimeDays must be ${MIN_RETENTION_DAYS}`);
    }
    if (
      !Number.isFinite(retention.sizePercent) ||
      retention.sizePercent < MIN_RETENTION_SIZE_PERCENT ||
      retention.sizePercent > MAX_RETENTION_SIZE_PERCENT
    ) {
      errors.push(
        `retention.sizePercent must be between ${MIN_RETENTION_SIZE_PERCENT} and ${MAX_RETENTION_SIZE_PERCENT}`
      );
    }
    if (retention.sizeSafetyNet !== true) {
      errors.push('retention.sizeSafetyNet must be true');
    }
    if (!isPositiveNumber(retention.tsdbSizeGb)) {
      errors.push('retention.tsdbSizeGb must be > 0');
    }
    const flags = retention.flags ?? {};
    if (flags.time !== '--storage.tsdb.retention.time') {
      errors.push('retention.flags.time must be --storage.tsdb.retention.time');
    }
    if (flags.size !== '--storage.tsdb.retention.size') {
      errors.push('retention.flags.size must be --storage.tsdb.retention.size');
    }
  }
  const sizing = config.sizing;
  if (!sizing || typeof sizing !== 'object') {
    errors.push('sizing is required');
  } else {
    if (sizing.formula !== SIZING_FORMULA) {
      errors.push(`sizing.formula must be ${SIZING_FORMULA}`);
    }
    if (sizing.minBytesPerSample !== BYTES_PER_SAMPLE_MIN) {
      errors.push(`sizing.minBytesPerSample must be ${BYTES_PER_SAMPLE_MIN}`);
    }
    if (sizing.maxBytesPerSample !== BYTES_PER_SAMPLE_MAX) {
      errors.push(`sizing.maxBytesPerSample must be ${BYTES_PER_SAMPLE_MAX}`);
    }
  }
  const dashboards = config.dashboards;
  if (
    !dashboards ||
    typeof dashboards !== 'object' ||
    !nonEmptyString(dashboards.path) ||
    !nonEmptyString(dashboards.uid) ||
    !Array.isArray(dashboards.panels) ||
    dashboards.panels.length < 4
  ) {
    errors.push('dashboards must define path, uid and at least 4 panels');
  }
  const alerting = config.alerting;
  if (!alerting || typeof alerting !== 'object') {
    errors.push('alerting is required');
  } else {
    if (alerting.baselinePath !== DEFAULT_BASELINE_PATH) {
      errors.push(`alerting.baselinePath must be ${DEFAULT_BASELINE_PATH}`);
    }
    if (!nonEmptyString(alerting.rulesPath)) {
      errors.push('alerting.rulesPath is required');
    }
    const thresholds = alerting.thresholds;
    if (
      !thresholds ||
      !isPositiveNumber(thresholds.p95Ms) ||
      !Number.isFinite(thresholds.errorRate) ||
      thresholds.errorRate <= 0 ||
      thresholds.errorRate >= 1
    ) {
      errors.push(
        'alerting.thresholds must define p95Ms > 0 and 0 < errorRate < 1'
      );
    }
    if (
      !Array.isArray(alerting.rules) ||
      !REQUIRED_ALERT_RULES.every((rule) => alerting.rules.includes(rule))
    ) {
      errors.push(
        `alerting.rules must include ${REQUIRED_ALERT_RULES.join(', ')}`
      );
    }
  }
  const instrumentation = config.instrumentation;
  if (!instrumentation || typeof instrumentation !== 'object') {
    errors.push('instrumentation is required');
  } else {
    for (const side of ['server', 'client']) {
      const entry = instrumentation[side];
      if (!entry || typeof entry !== 'object') {
        errors.push(`instrumentation.${side} is required`);
        continue;
      }
      if (!nonEmptyString(entry.module)) {
        errors.push(`instrumentation.${side}.module is required`);
      }
      if (
        !Array.isArray(entry.env) ||
        entry.env.length === 0 ||
        !entry.env.some((name) => /OTEL_EXPORTER_OTLP_ENDPOINT/.test(name))
      ) {
        errors.push(
          `instrumentation.${side}.env must include its OTEL endpoint variable`
        );
      }
      if (
        !Array.isArray(entry.wiredIn) ||
        entry.wiredIn.length === 0 ||
        !entry.wiredIn.every(nonEmptyString)
      ) {
        errors.push(`instrumentation.${side}.wiredIn is required`);
      }
      if (entry.failClosed !== true) {
        errors.push(`instrumentation.${side}.failClosed must be true`);
      }
    }
    if (instrumentation.server?.metricsEndpoint !== '/metrics') {
      errors.push('instrumentation.server.metricsEndpoint must be /metrics');
    }
  }
  const provisioning = config.provisioning;
  if (
    !provisioning ||
    typeof provisioning !== 'object' ||
    !nonEmptyString(provisioning.module) ||
    !nonEmptyString(provisioning.stagingMain) ||
    !nonEmptyString(provisioning.stagingVars) ||
    !Array.isArray(provisioning.files) ||
    provisioning.files.length === 0
  ) {
    errors.push(
      'provisioning must define module, staging files and config files'
    );
  }
  const rollback = config.rollback;
  if (!rollback || typeof rollback !== 'object') {
    errors.push('rollback is required');
  } else {
    if (rollback.action !== 'revert-retention-flags') {
      errors.push('rollback.action must be revert-retention-flags');
    }
    if (rollback.terraformVariable !== 'observability_enable_retention_flags') {
      errors.push(
        'rollback.terraformVariable must be observability_enable_retention_flags'
      );
    }
    if (
      !Array.isArray(rollback.flags) ||
      !rollback.flags.includes('--storage.tsdb.retention.time') ||
      !rollback.flags.includes('--storage.tsdb.retention.size')
    ) {
      errors.push(
        'rollback.flags must include --storage.tsdb.retention.time and --storage.tsdb.retention.size'
      );
    }
    if (
      !Array.isArray(rollback.steps) ||
      rollback.steps.length === 0 ||
      !rollback.steps.every(nonEmptyString)
    ) {
      errors.push('rollback.steps must describe the rollback procedure');
    }
  }
  const documentation = config.documentation;
  if (
    !documentation ||
    typeof documentation !== 'object' ||
    !nonEmptyString(documentation.doc) ||
    !nonEmptyString(documentation.traceability) ||
    !nonEmptyString(documentation.design)
  ) {
    errors.push('documentation must define doc, traceability and design paths');
  }
  const verification = config.verification;
  if (
    !verification ||
    typeof verification !== 'object' ||
    verification.script !== 'scripts/ci/observability-stack.mjs' ||
    verification.deployJob !== 'cd-stage11-observability-stack' ||
    !nonEmptyString(verification.artifact) ||
    !nonEmptyString(verification.workflow)
  ) {
    errors.push(
      'verification must define script, deployJob, artifact and workflow'
    );
  }
  if (!sameRegistration(config.aggregatorRegistration)) {
    errors.push(
      'aggregatorRegistration must match STAGE11_AGGREGATOR_REGISTRATION'
    );
  }
  return errors;
}

export function computeRetentionBytes({
  seconds,
  samplesPerSecond,
  bytesPerSample,
} = {}) {
  if (!isPositiveNumber(seconds)) {
    throw new Error('seconds must be a positive number');
  }
  if (!isPositiveNumber(samplesPerSecond)) {
    throw new Error('samplesPerSecond must be a positive number');
  }
  if (
    !Number.isFinite(bytesPerSample) ||
    bytesPerSample < BYTES_PER_SAMPLE_MIN ||
    bytesPerSample > BYTES_PER_SAMPLE_MAX
  ) {
    throw new Error(
      `bytesPerSample must be between ${BYTES_PER_SAMPLE_MIN} and ${BYTES_PER_SAMPLE_MAX}`
    );
  }
  return Math.round(seconds * samplesPerSecond * bytesPerSample);
}

function thresholdValues(dashboard, title) {
  const panels = Array.isArray(dashboard?.panels) ? dashboard.panels : [];
  const panel = panels.find((item) => item?.title === title);
  const steps =
    panel?.fieldConfig?.defaults?.thresholds?.steps ??
    panel?.thresholds?.steps ??
    [];
  return steps
    .map((step) => step?.value)
    .filter((value) => typeof value === 'number');
}

export function evaluateBaselineThresholds({
  baseline,
  config,
  alertRulesText,
  dashboard,
}) {
  const errors = [];
  const checks = {
    baselineMatchesConfig: false,
    latencyRule: false,
    errorRateRule: false,
    dashboardThresholds: false,
  };
  const baseThresholds = baseline?.thresholds;
  const cfgThresholds = config?.alerting?.thresholds;
  if (
    !baseThresholds ||
    !isPositiveNumber(baseThresholds.p95Ms) ||
    !Number.isFinite(baseThresholds.errorRate)
  ) {
    errors.push('baseline.thresholds must define p95Ms and errorRate');
    return { ok: false, checks, errors };
  }
  if (
    cfgThresholds?.p95Ms === baseThresholds.p95Ms &&
    cfgThresholds?.errorRate === baseThresholds.errorRate
  ) {
    checks.baselineMatchesConfig = true;
  } else {
    errors.push(
      'config.alerting.thresholds must match Stage 8 baseline.json thresholds'
    );
  }
  if (!nonEmptyString(alertRulesText)) {
    errors.push(`alert rules file missing: ${config?.alerting?.rulesPath}`);
  } else {
    const rules = config?.alerting?.rules ?? REQUIRED_ALERT_RULES;
    for (const rule of rules) {
      if (!alertRulesText.includes(rule)) {
        errors.push(`alert rules must include ${rule}`);
      }
    }
    const expressionText = alertRulesText
      .split('\n')
      .filter((line) => /^\s*expr:/.test(line))
      .join('\n');
    const latencyRe = new RegExp(
      `>\\s*${escapeRegex(baseThresholds.p95Ms)}\\b`
    );
    if (latencyRe.test(expressionText)) {
      checks.latencyRule = true;
    } else {
      errors.push(
        `latency alert rule must use threshold > ${baseThresholds.p95Ms}`
      );
    }
    const errorRe = new RegExp(
      `>\\s*${escapeRegex(baseThresholds.errorRate)}\\b`
    );
    if (errorRe.test(expressionText)) {
      checks.errorRateRule = true;
    } else {
      errors.push(
        `error-rate alert rule must use threshold > ${baseThresholds.errorRate}`
      );
    }
  }
  if (!dashboard || typeof dashboard !== 'object') {
    errors.push('dashboard JSON is missing or invalid');
  } else {
    const latencyValues = thresholdValues(dashboard, 'HTTP p95 latency (ms)');
    const errorValues = thresholdValues(dashboard, 'HTTP error rate');
    if (
      latencyValues.includes(baseThresholds.p95Ms) &&
      errorValues.includes(baseThresholds.errorRate)
    ) {
      checks.dashboardThresholds = true;
    } else {
      errors.push(
        'dashboard panels must use the Stage 8 baseline.json thresholds'
      );
    }
  }
  return { ok: errors.length === 0, checks, errors };
}

export function buildRollbackPlan(config, { now = new Date() } = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    throw new Error('now must be a valid date');
  }
  if (!config?.rollback) {
    throw new Error('config.rollback is required');
  }
  return {
    kind: ROLLBACK_KIND,
    generatedAt: nowDate.toISOString(),
    action: config.rollback.action,
    terraformVariable: config.rollback.terraformVariable,
    set: { [config.rollback.terraformVariable]: false },
    flagsRemoved: [...(config.rollback.flags ?? [])],
    from: {
      retentionTime: config.retention?.time ?? null,
      retentionSizePercent: config.retention?.sizePercent ?? null,
    },
    steps: [...(config.rollback.steps ?? [])],
  };
}

function addCheck(errors, key, ok, checkErrors) {
  for (const message of checkErrors) errors.push(`${key}: ${message}`);
  return Boolean(ok);
}

export function verifyObservabilityStack({
  root = process.cwd(),
  configPath = DEFAULT_CONFIG_PATH,
  baselinePath = DEFAULT_BASELINE_PATH,
  now = new Date(),
  overrides = {},
  config,
  baseline,
} = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) throw new Error('now must be a valid date');
  const resolvedConfig =
    config ??
    (overrides[configPath] !== undefined
      ? JSON.parse(String(overrides[configPath]))
      : readJson(path.resolve(root, configPath), 'config'));
  const resolvedBaseline =
    baseline ??
    (overrides[baselinePath] !== undefined
      ? JSON.parse(String(overrides[baselinePath]))
      : readJson(path.resolve(root, baselinePath), 'baseline'));
  const text = (relativePath) => readText(root, relativePath, overrides);
  const errors = [];
  const checks = {};

  const configErrors = validateConfig(resolvedConfig);
  checks.config = addCheck(
    errors,
    'config',
    configErrors.length === 0,
    configErrors
  );

  const designText = text(resolvedConfig.documentation?.design ?? '');
  const docText = text(resolvedConfig.documentation?.doc ?? '');
  const traceText = text(resolvedConfig.documentation?.traceability ?? '');
  const pipelineText = text('docs/ci-cd/ci-cd-pipeline-empresarial.md');
  const deployText = text('.github/workflows/deploy.yml');
  const hostingErrors = [];
  if (
    !designText ||
    !/hosting decision/i.test(designText) ||
    !/self-host/i.test(designText) ||
    !/14d\s*<\s*30d/i.test(designText) ||
    !/Grafana Cloud/i.test(designText)
  ) {
    hostingErrors.push(
      'design.md must record the self-host decision and the 14d < 30d Grafana Cloud constraint'
    );
  }
  checks.hosting = addCheck(
    errors,
    'hosting',
    hostingErrors.length === 0,
    hostingErrors
  );

  const sizingErrors = [];
  if (
    !docText ||
    !docText.includes(SIZING_FORMULA) ||
    !docText.includes('--storage.tsdb.retention.time') ||
    !docText.includes('--storage.tsdb.retention.size')
  ) {
    sizingErrors.push(
      'doc must document the sizing formula, retention.time and retention.size'
    );
  }
  try {
    const sample = computeRetentionBytes({
      seconds: 30 * 86400,
      samplesPerSecond: 1000,
      bytesPerSample: 2,
    });
    if (sample !== 5_184_000_000) {
      sizingErrors.push('sizing formula sample mismatch');
    }
  } catch (error) {
    sizingErrors.push(error.message);
  }
  checks.sizing = addCheck(
    errors,
    'sizing',
    sizingErrors.length === 0,
    sizingErrors
  );

  const moduleMain = text(`${resolvedConfig.provisioning?.module}/main.tf`);
  const moduleVars = text(
    `${resolvedConfig.provisioning?.module}/variables.tf`
  );
  const moduleOutputs = text(
    `${resolvedConfig.provisioning?.module}/outputs.tf`
  );
  const stagingMain = text(resolvedConfig.provisioning?.stagingMain ?? '');
  const stagingVars = text(resolvedConfig.provisioning?.stagingVars ?? '');
  const infraErrors = [];
  if (!moduleMain || !moduleVars || !moduleOutputs) {
    infraErrors.push('observability Terraform module files are required');
  } else {
    if (!/resource\s+"aws_efs_file_system"/.test(moduleMain)) {
      infraErrors.push('module must provision EFS for the Prometheus TSDB');
    }
    if (
      !moduleMain.includes(
        '--storage.tsdb.retention.time=${var.prometheus_retention_time}'
      )
    ) {
      infraErrors.push(
        'module must wire --storage.tsdb.retention.time from prometheus_retention_time'
      );
    }
    if (
      !moduleMain.includes(
        '--storage.tsdb.retention.size=${local.prometheus_retention_size_bytes}'
      )
    ) {
      infraErrors.push(
        'module must wire --storage.tsdb.retention.size from the disk percentage'
      );
    }
    for (const service of ['prometheus', 'grafana', 'otel_collector']) {
      if (!moduleMain.includes(`resource "aws_ecs_service" "${service}"`)) {
        infraErrors.push(`module must provision the ${service} ECS service`);
      }
    }
    if (
      !/variable\s+"prometheus_retention_time"[\s\S]*?default\s*=\s*"30d"/.test(
        moduleVars
      )
    ) {
      infraErrors.push('module prometheus_retention_time must default to 30d');
    }
    if (
      !/variable\s+"prometheus_retention_size_percent"[\s\S]*?default\s*=\s*80/.test(
        moduleVars
      )
    ) {
      infraErrors.push(
        'module prometheus_retention_size_percent must default to 80'
      );
    }
    if (
      !/>= 80 && var\.prometheus_retention_size_percent <= 85/.test(moduleVars)
    ) {
      infraErrors.push('module must validate retention.size percent in 80-85');
    }
    if (
      !/variable\s+"enable_retention_flags"[\s\S]*?default\s*=\s*true/.test(
        moduleVars
      )
    ) {
      infraErrors.push(
        'module must expose enable_retention_flags (rollback switch)'
      );
    }
    if (!moduleVars.includes('prom/prometheus:')) {
      infraErrors.push('module must pin the Prometheus image');
    }
    if (!moduleVars.includes('grafana/grafana:')) {
      infraErrors.push('module must pin the Grafana image');
    }
    if (!moduleVars.includes('otel/opentelemetry-collector')) {
      infraErrors.push('module must pin the OTel collector image');
    }
  }
  if (
    !stagingMain ||
    !/module\s+"observability"/.test(stagingMain) ||
    !stagingMain.includes('source = "../../modules/observability"') ||
    !stagingMain.includes(
      'prometheus_retention_time        = var.observability_prometheus_retention_time'
    ) ||
    !stagingMain.includes(
      'enable_retention_flags           = var.observability_enable_retention_flags'
    )
  ) {
    infraErrors.push(
      'staging main.tf must wire module "observability" and its retention variables'
    );
  }
  if (
    !stagingVars ||
    !/variable\s+"observability_prometheus_retention_time"[\s\S]*?default\s*=\s*"30d"/.test(
      stagingVars
    ) ||
    !/variable\s+"observability_prometheus_retention_size_percent"[\s\S]*?default\s*=\s*80/.test(
      stagingVars
    ) ||
    !/variable\s+"observability_enable_retention_flags"[\s\S]*?default\s*=\s*true/.test(
      stagingVars
    )
  ) {
    infraErrors.push(
      'staging variables.tf must declare observability retention variables'
    );
  }
  checks.infrastructure = addCheck(
    errors,
    'infrastructure',
    infraErrors.length === 0,
    infraErrors
  );

  const deployFiles = resolvedConfig.provisioning?.files ?? [];
  const prometheusConfig = text('deploy/observability/prometheus.yml');
  const otelConfig = text('deploy/observability/otel-collector.yml');
  let dashboard = null;
  const dashboardText = text(resolvedConfig.dashboards?.path ?? '');
  if (dashboardText) {
    try {
      dashboard = JSON.parse(dashboardText);
    } catch {
      dashboard = null;
    }
  } else if (overrides[resolvedConfig.dashboards?.path] !== undefined) {
    try {
      dashboard = JSON.parse(
        String(overrides[resolvedConfig.dashboards?.path])
      );
    } catch {
      dashboard = null;
    }
  }
  const dashboardErrors = [];
  for (const file of deployFiles) {
    if (!text(file)) dashboardErrors.push(`missing file: ${file}`);
  }
  if (
    !prometheusConfig ||
    !prometheusConfig.includes('metrics_path: /metrics') ||
    !prometheusConfig.includes('api:3000') ||
    !prometheusConfig.includes('rule_files')
  ) {
    dashboardErrors.push(
      'prometheus.yml must scrape api:3000 /metrics and load alert rules'
    );
  }
  if (
    !otelConfig ||
    !otelConfig.includes('otlp:') ||
    !otelConfig.includes('4317') ||
    !otelConfig.includes('4318') ||
    !otelConfig.includes('prometheus:')
  ) {
    dashboardErrors.push(
      'otel-collector.yml must receive OTLP (4317/4318) and export Prometheus metrics'
    );
  }
  if (!dashboard || typeof dashboard !== 'object') {
    dashboardErrors.push('grafana dashboard must be valid JSON');
  } else {
    if (dashboard.uid !== resolvedConfig.dashboards?.uid) {
      dashboardErrors.push('dashboard uid must match config.dashboards.uid');
    }
    const titles = (dashboard.panels ?? []).map((panel) => panel?.title);
    for (const expected of resolvedConfig.dashboards?.panels ?? []) {
      if (!titles.includes(expected)) {
        dashboardErrors.push(`dashboard must include panel ${expected}`);
      }
    }
  }
  checks.dashboards = addCheck(
    errors,
    'dashboards',
    dashboardErrors.length === 0,
    dashboardErrors
  );

  const thresholdResult = evaluateBaselineThresholds({
    baseline: resolvedBaseline,
    config: resolvedConfig,
    alertRulesText: text(resolvedConfig.alerting?.rulesPath ?? ''),
    dashboard,
  });
  checks.alerting = addCheck(
    errors,
    'alerting',
    thresholdResult.ok,
    thresholdResult.errors
  );

  const serverTelemetry = text(
    resolvedConfig.instrumentation?.server?.module ?? ''
  );
  const clientTelemetry = text(
    resolvedConfig.instrumentation?.client?.module ?? ''
  );
  const serverBin = text('apps/server/src/bin/index.ts');
  const serverApp = text('apps/server/src/app.ts');
  const serverMetrics = text('apps/server/src/socket/monitor/metrics.ts');
  const clientMain = text('apps/client/src/main.jsx');
  const instrumentationErrors = [];
  // Se validan las rutas de cableado declaradas en config.
  for (const wiredPath of resolvedConfig.instrumentation?.server?.wiredIn ??
    []) {
    if (!text(wiredPath)) {
      instrumentationErrors.push(`missing server wiring file: ${wiredPath}`);
    }
  }
  for (const wiredPath of resolvedConfig.instrumentation?.client?.wiredIn ??
    []) {
    if (!text(wiredPath)) {
      instrumentationErrors.push(`missing client wiring file: ${wiredPath}`);
    }
  }
  if (
    !serverTelemetry ||
    !serverTelemetry.includes('OTEL_EXPORTER_OTLP_ENDPOINT') ||
    !serverTelemetry.includes('/v1/traces') ||
    !serverTelemetry.includes('/v1/metrics') ||
    !serverTelemetry.includes('/v1/logs') ||
    !serverTelemetry.includes('initTelemetryFromEnv')
  ) {
    instrumentationErrors.push(
      'server telemetry must export OTLP traces/metrics/logs fail-closed'
    );
  }
  if (
    !serverBin ||
    !serverBin.includes('telemetry') ||
    !serverBin.includes('initTelemetryFromEnv()')
  ) {
    instrumentationErrors.push(
      'server bin/index.ts must call initTelemetryFromEnv()'
    );
  }
  if (
    !serverApp ||
    !serverApp.includes('telemetry.middleware') ||
    !/app\.get\('\/metrics'/.test(serverApp) ||
    !serverApp.includes('register.metrics()')
  ) {
    instrumentationErrors.push(
      'server app.ts must wire telemetry.middleware and expose /metrics'
    );
  }
  if (
    !serverMetrics ||
    !serverMetrics.includes('http_request_duration_ms') ||
    !serverMetrics.includes('http_requests_total')
  ) {
    instrumentationErrors.push(
      'server metrics.ts must expose HTTP metrics for Prometheus'
    );
  }
  if (
    !clientTelemetry ||
    !clientTelemetry.includes('VITE_OTEL_EXPORTER_OTLP_ENDPOINT') ||
    !clientTelemetry.includes('/v1/traces') ||
    !clientTelemetry.includes('/v1/metrics') ||
    !clientTelemetry.includes('sendBeacon')
  ) {
    instrumentationErrors.push(
      'client telemetry must export OTLP traces/metrics fail-closed'
    );
  }
  if (
    !clientMain ||
    !clientMain.includes("from './config/telemetry'") ||
    !clientMain.includes('telemetry.init') ||
    !clientMain.includes('recordPageLoad')
  ) {
    instrumentationErrors.push(
      'client main.jsx must initialize telemetry and record the page load'
    );
  }
  if (
    resolvedConfig.instrumentation?.server?.test &&
    !text(resolvedConfig.instrumentation.server.test)
  ) {
    instrumentationErrors.push('server telemetry unit test is required');
  }
  if (
    resolvedConfig.instrumentation?.client?.test &&
    !text(resolvedConfig.instrumentation.client.test)
  ) {
    instrumentationErrors.push('client telemetry unit test is required');
  }
  checks.instrumentation = addCheck(
    errors,
    'instrumentation',
    instrumentationErrors.length === 0,
    instrumentationErrors
  );

  const rollbackErrors = [];
  try {
    const plan = buildRollbackPlan(resolvedConfig, { now: nowDate });
    if (
      plan.action !== 'revert-retention-flags' ||
      plan.set.observability_enable_retention_flags !== false ||
      !plan.flagsRemoved.includes('--storage.tsdb.retention.time') ||
      !plan.flagsRemoved.includes('--storage.tsdb.retention.size') ||
      plan.steps.length === 0
    ) {
      rollbackErrors.push('rollback plan must revert both retention flags');
    }
  } catch (error) {
    rollbackErrors.push(error.message);
  }
  if (
    !docText ||
    !/rollback/i.test(docText) ||
    !docText.includes('observability_enable_retention_flags') ||
    !/revertir.*flags|revert.*flags/i.test(docText)
  ) {
    rollbackErrors.push(
      'doc must document the rollback (revert retention flags in staging)'
    );
  }
  checks.rollback = addCheck(
    errors,
    'rollback',
    rollbackErrors.length === 0,
    rollbackErrors
  );

  const docsErrors = [];
  if (!docText)
    docsErrors.push('missing docs/ci-cd/stage11-observability-stack.md');
  if (!traceText) {
    docsErrors.push(
      'missing docs/traceability/cd-stage11-observability-stack.md'
    );
  } else if (!traceText.includes('cd-stage11-observability-stack')) {
    docsErrors.push(
      'traceability must reference cd-stage11-observability-stack'
    );
  }
  if (
    !docText ||
    !docText.includes('seconds × samples/s × 1-2 bytes/sample') ||
    !docText.includes('Grafana Cloud') ||
    !docText.includes('OpenTelemetry')
  ) {
    docsErrors.push(
      'doc must cover the sizing formula, hosting decision and OpenTelemetry wiring'
    );
  }
  checks.documentation = addCheck(
    errors,
    'documentation',
    docsErrors.length === 0,
    docsErrors
  );

  const pipelineErrors = [];
  if (
    !pipelineText ||
    !/cd-stage11-observability-stack \[BLOCKING\] \(exists\)/.test(pipelineText)
  ) {
    pipelineErrors.push(
      'pipeline doc must mark cd-stage11-observability-stack [BLOCKING] (exists)'
    );
  }
  checks.pipeline = addCheck(
    errors,
    'pipeline',
    pipelineErrors.length === 0,
    pipelineErrors
  );

  const deployJobErrors = [];
  if (!deployText) {
    deployJobErrors.push('deploy.yml is missing');
  } else {
    if (!/^ {2}cd-stage11-observability-stack:/m.test(deployText)) {
      deployJobErrors.push(
        'deploy.yml must define the cd-stage11-observability-stack job'
      );
    }
    if (!deployText.includes('scripts/ci/observability-stack.mjs verify')) {
      deployJobErrors.push(
        'deploy job must run scripts/ci/observability-stack.mjs verify'
      );
    }
    if (
      !deployText.includes(
        'evidence-stage11-observability-stack-${{ github.run_id }}'
      ) ||
      !deployText.includes('retention-days: 90')
    ) {
      deployJobErrors.push(
        'deploy job must upload the evidence artifact for 90 days'
      );
    }
  }
  checks.deployJob = addCheck(
    errors,
    'deployJob',
    deployJobErrors.length === 0,
    deployJobErrors
  );

  const registrationErrors = sameRegistration(
    resolvedConfig.aggregatorRegistration
  )
    ? []
    : ['aggregatorRegistration must match STAGE11_AGGREGATOR_REGISTRATION'];
  checks.aggregatorRegistration = addCheck(
    errors,
    'aggregatorRegistration',
    registrationErrors.length === 0,
    registrationErrors
  );

  return {
    kind: REPORT_KIND,
    change: 'cd-stage11-observability-stack',
    generatedAt: nowDate.toISOString(),
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    checks,
    alerting: thresholdResult.checks,
    baselineThresholds: {
      p95Ms: resolvedBaseline?.thresholds?.p95Ms ?? null,
      errorRate: resolvedBaseline?.thresholds?.errorRate ?? null,
    },
    aggregatorRegistration: STAGE11_AGGREGATOR_REGISTRATION,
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
    let baseline;
    const baselinePath = args.baseline || DEFAULT_BASELINE_PATH;
    try {
      baseline = readJson(baselinePath, 'baseline');
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    const report = verifyObservabilityStack({
      config,
      baseline,
      root: process.cwd(),
      now: nowDate,
    });
    try {
      writeJson(args.out || DEFAULT_OUT_PATH, report);
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    console.log(
      `Observability stack ${report.verdict} (${report.errors.length} error(s))`
    );
    return report.verdict === 'PASS' ? 0 : 1;
  }
  if (subcommand === 'sizing') {
    const seconds =
      args.seconds !== undefined
        ? Number(args.seconds)
        : args.days !== undefined
          ? Number(args.days) * 86400
          : NaN;
    const samplesPerSecond = Number(args['samples-per-second']);
    const bytesPerSample =
      args['bytes-per-sample'] !== undefined
        ? Number(args['bytes-per-sample'])
        : 1;
    try {
      const bytes = computeRetentionBytes({
        seconds,
        samplesPerSecond,
        bytesPerSample,
      });
      const report = {
        kind: SIZING_KIND,
        generatedAt: nowDate.toISOString(),
        formula: SIZING_FORMULA,
        seconds,
        samplesPerSecond,
        bytesPerSample,
        bytes,
        gib: Math.round((bytes / 1024 ** 3) * 100) / 100,
      };
      writeJson(args.out || DEFAULT_SIZING_OUT_PATH, report);
      console.log(`Retention sizing: ${bytes} bytes (${report.gib} GiB)`);
      return 0;
    } catch (error) {
      console.error(error.message);
      return 2;
    }
  }
  if (subcommand === 'rollback') {
    try {
      const plan = buildRollbackPlan(config, { now: nowDate });
      writeJson(args.out || DEFAULT_ROLLBACK_OUT_PATH, plan);
      console.log(`Rollback plan: ${plan.action}`);
      return 0;
    } catch (error) {
      console.error(error.message);
      return 2;
    }
  }
  console.error(
    'Usage: observability-stack.mjs <verify|sizing|rollback> [options]'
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
