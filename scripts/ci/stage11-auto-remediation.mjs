#!/usr/bin/env node

// ============================================================================
// stage11-auto-remediation.mjs — ECS auto-remediation + assisted actions
// (Stage 11, change `cd-stage11-auto-remediation-ecs`).
// ============================================================================
// ECS es la plataforma (Fargate): el scheduler reemplaza tasks unhealthy y el
// deployment circuit breaker hace rollback automatico. Este change NO agrega
// logica de reinicio propia (ADR-001); verifica que la configuracion exista y
// anade alerta de crash-loop + acciones asistidas auditadas (ADR-002).
//
// Subcomandos:
//   verify   verifica healthCheck del contenedor, health check del ALB target
//            group, configuracion ECS (min/max healthy percent, circuit
//            breaker, desiredCount >= 2) y, si recibe --status, el estado real
//            de los servicios staging/produccion (fail-closed).
//   alert    evalua eventos de reemplazo de tasks y dispara alerta de
//            crash-loop si supera el umbral (default 3 reemplazos en 5 min).
//   assisted valida y construye el plan + registro de auditoria para una
//            accion asistida via workflow_dispatch (rollback, flag-off,
//            force-scale). No ejecuta cambios; el workflow ejecuta el plan.
//
// Exit: 0 PASS/OK; 1 FAIL/ALERT; 2 uso/lectura/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';

export const REPORT_KIND = 'stage11-auto-remediation-ecs';
export const ALERT_KIND = 'stage11-crash-loop-alert';
export const ASSISTED_KIND = 'stage11-assisted-action';
export const ASSISTED_ACTIONS = ['rollback', 'flag-off', 'force-scale'];
export const ASSISTED_TARGETS = ['staging', 'production'];
export const CRASH_LOOP_THRESHOLD = { maxReplacements: 3, windowMinutes: 5 };
export const MIN_DESIRED_COUNT = 2;
export const MAX_DESIRED_COUNT = 20;
export const DEFAULT_PATHS = {
  ecsTf: 'infrastructure/modules/ecs/main.tf',
  ecsVars: 'infrastructure/modules/ecs/variables.tf',
  albTf: 'infrastructure/modules/alb/main.tf',
  albVars: 'infrastructure/modules/alb/variables.tf',
  taskDefJson: 'deploy/ecs/task-definition.staging.template.json',
};
/**
 * Contrato de registro para `ci-stage11-aggregator-topology` (task 1.6).
 * Ese change aun no ha aterrizado; cuando lo haga, debe registrar este modo,
 * el job y el skip condicional por falta de AWS en `DISABLED_JOBS` y en el
 * mapa de topologia `STAGE11_TOPOLOGY`. El job usa el mismo gate.
 */
export const STAGE11_AGGREGATOR_REGISTRATION = {
  mode: 'stage11-monitoring',
  root: 'stage11-complete',
  job: 'cd-stage11-auto-remediation-ecs',
  conditionalSkip: {
    flag: 'AWS_ROLE_ARN',
    activeWhen: "vars.AWS_ROLE_ARN == ''",
    ledger: 'DISABLED_JOBS/topology map',
    owner: 'ci-stage11-aggregator-topology',
    authorizedWhenFlagFalsy: true,
  },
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

function readText(filePath) {
  return fs.readFileSync(filePath, 'utf8');
}

function extractBlock(text, openIndex) {
  if (openIndex < 0 || text[openIndex] !== '{') return null;
  let depth = 0;
  for (let i = openIndex; i < text.length; i += 1) {
    const char = text[i];
    if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(openIndex, i + 1);
    }
  }
  return null;
}

function blockAfter(text, pattern) {
  const match = pattern.exec(text);
  if (!match) return null;
  const brace = text.indexOf('{', match.index);
  return extractBlock(text, brace);
}

function numberFrom(block, key) {
  const match = new RegExp(`\\b${key}\\s*=\\s*(\\d+)`).exec(block ?? '');
  return match ? Number(match[1]) : null;
}

function validateHealthCheck(healthCheck, label) {
  const errors = [];
  if (!healthCheck || typeof healthCheck !== 'object') {
    return [`${label}: container healthCheck is missing`];
  }
  const command = Array.isArray(healthCheck.command)
    ? healthCheck.command.join(' ')
    : String(healthCheck.command ?? '');
  if (!command.includes('/health')) {
    errors.push(`${label}: healthCheck command must probe /health`);
  }
  for (const key of ['interval', 'timeout', 'retries']) {
    if (!Number.isFinite(healthCheck[key]) || healthCheck[key] <= 0) {
      errors.push(`${label}: healthCheck ${key} must be a positive number`);
    }
  }
  if (
    !Number.isFinite(healthCheck.startPeriod) ||
    healthCheck.startPeriod < 0
  ) {
    errors.push(`${label}: healthCheck startPeriod must be >= 0`);
  }
  return errors;
}

export function validateTaskDefinitionJson(text) {
  const errors = [];
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      errors: [`Invalid task definition JSON: ${error.message}`],
    };
  }
  const container = parsed?.containerDefinitions?.[0];
  if (!container) {
    return {
      ok: false,
      errors: ['Task definition has no containerDefinitions'],
    };
  }
  errors.push(
    ...validateHealthCheck(
      container.healthCheck,
      `task ${container.name ?? 'api'}`
    )
  );
  return {
    ok: errors.length === 0,
    errors,
    healthCheck: container.healthCheck ?? null,
  };
}

export function validateTaskDefinitionTf(text) {
  const errors = [];
  const block = blockAfter(text, /healthCheck\s*=\s*\{/);
  if (!block) {
    return {
      ok: false,
      errors: ['ECS task definition must declare container healthCheck'],
    };
  }
  const commandMatch = /command\s*=\s*\[([\s\S]*?)\]/.exec(block);
  const command = commandMatch ? commandMatch[1] : '';
  if (!command.includes('/health')) {
    errors.push('ECS healthCheck command must probe /health');
  }
  const healthCheck = {
    command: command
      .split(',')
      .map((part) => part.trim().replace(/^"|"$/g, '')),
    interval: numberFrom(block, 'interval'),
    timeout: numberFrom(block, 'timeout'),
    retries: numberFrom(block, 'retries'),
    startPeriod: numberFrom(block, 'startPeriod'),
  };
  errors.push(...validateHealthCheck(healthCheck, 'ECS task definition'));
  return { ok: errors.length === 0, errors, healthCheck };
}

export function validateAlbTf(text, albVariablesText = '') {
  const errors = [];
  const resource = blockAfter(
    text,
    /resource\s+"aws_lb_target_group"\s+"api"\s*\{/
  );
  if (!resource) {
    return { ok: false, errors: ['ALB target group resource not found'] };
  }
  const health = blockAfter(resource, /health_check\s*\{/);
  if (!health) {
    return {
      ok: false,
      errors: ['ALB target group has no health_check block'],
    };
  }
  if (!/\benabled\s*=\s*true\b/.test(health)) {
    errors.push('ALB target group health_check must be enabled = true');
  }
  const pathMatch = /path\s*=\s*(.+)/.exec(health);
  const pathValue = pathMatch ? pathMatch[1].trim() : '';
  if (!pathValue) {
    errors.push('ALB target group health_check must set a path');
  } else if (pathValue.includes('var.health_check_path')) {
    const pathVar = blockAfter(
      albVariablesText,
      /variable\s+"health_check_path"\s*\{/
    );
    if (!pathVar || !/\/health/.test(pathVar)) {
      errors.push('ALB health_check_path variable must default to /health');
    }
  } else if (!pathValue.includes('/health')) {
    errors.push('ALB target group health check path must include /health');
  }
  if (!/matcher\s*=\s*"200"/.test(health)) {
    errors.push('ALB target group health_check matcher must be "200"');
  }
  for (const key of [
    'interval',
    'timeout',
    'healthy_threshold',
    'unhealthy_threshold',
  ]) {
    const value = numberFrom(health, key);
    if (!Number.isFinite(value) || value <= 0) {
      errors.push(
        `ALB target group health_check ${key} must be a positive number`
      );
    }
  }
  return {
    ok: errors.length === 0,
    errors,
    healthCheck: health.trim(),
  };
}

export function validateEcsServiceTf({ ecsText, ecsVariablesText }) {
  const errors = [];
  const service = blockAfter(
    ecsText,
    /resource\s+"aws_ecs_service"\s+"api"\s*\{/
  );
  if (!service) {
    return { ok: false, errors: ['ECS service resource not found'] };
  }
  const minHealthy = numberFrom(service, 'deployment_minimum_healthy_percent');
  const maxPercent = numberFrom(service, 'deployment_maximum_percent');
  if (!Number.isFinite(minHealthy) || minHealthy < 0 || minHealthy > 100) {
    errors.push('deployment_minimum_healthy_percent must be between 0 and 100');
  }
  if (!Number.isFinite(maxPercent) || maxPercent < 100 || maxPercent > 200) {
    errors.push('deployment_maximum_percent must be between 100 and 200');
  }
  if (
    Number.isFinite(minHealthy) &&
    Number.isFinite(maxPercent) &&
    minHealthy > maxPercent
  ) {
    errors.push(
      'deployment_minimum_healthy_percent cannot exceed maximum_percent'
    );
  }
  const breaker = blockAfter(service, /deployment_circuit_breaker\s*\{/);
  if (!breaker) {
    errors.push('ECS service must enable deployment_circuit_breaker');
  } else {
    if (!/\benable\s*=\s*true\b/.test(breaker)) {
      errors.push('deployment_circuit_breaker must set enable = true');
    }
    if (!/\brollback\s*=\s*true\b/.test(breaker)) {
      errors.push('deployment_circuit_breaker must set rollback = true');
    }
  }
  const desiredVar = blockAfter(
    ecsVariablesText,
    /variable\s+"desired_count"\s*\{/
  );
  const desiredDefault = numberFrom(desiredVar, 'default');
  if (!Number.isFinite(desiredDefault) || desiredDefault < MIN_DESIRED_COUNT) {
    errors.push(
      `ECS desired_count default must be >= ${MIN_DESIRED_COUNT} (replacement keeps capacity)`
    );
  }
  return {
    ok: errors.length === 0,
    errors,
    config: {
      deploymentMinimumHealthyPercent: minHealthy,
      deploymentMaximumPercent: maxPercent,
      desiredCountDefault: desiredDefault,
    },
  };
}

export function validateLiveStatus(status) {
  const errors = [];
  const services = Array.isArray(status?.services) ? status.services : [];
  if (services.length === 0) {
    return {
      ok: false,
      errors: ['live status must include at least one service'],
    };
  }
  for (const environment of ['staging', 'production']) {
    const entry = services.find(
      (service) => service.environment === environment
    );
    if (!entry) {
      errors.push(`live status is missing environment "${environment}"`);
      continue;
    }
    if (
      !Number.isFinite(entry.desiredCount) ||
      entry.desiredCount < MIN_DESIRED_COUNT
    ) {
      errors.push(
        `${environment}: desiredCount must be >= ${MIN_DESIRED_COUNT} (got ${entry.desiredCount})`
      );
    }
    if (
      !Number.isFinite(entry.runningCount) ||
      entry.runningCount < 1 ||
      (Number.isFinite(entry.desiredCount) &&
        entry.runningCount > entry.desiredCount)
    ) {
      errors.push(
        `${environment}: runningCount must be between 1 and desiredCount (got ${entry.runningCount})`
      );
    }
    const controller =
      entry.deploymentController?.type ?? entry.deploymentController;
    if (controller !== 'ECS') {
      errors.push(
        `${environment}: deploymentController must be ECS (scheduler replacement)`
      );
    }
    const configuration = entry.deploymentConfiguration ?? {};
    const maxPercent = configuration.maximumPercent;
    const minHealthy = configuration.minimumHealthyPercent;
    if (!Number.isFinite(maxPercent) || maxPercent < 100 || maxPercent > 200) {
      errors.push(`${environment}: maximumPercent must be between 100 and 200`);
    }
    if (!Number.isFinite(minHealthy) || minHealthy < 0 || minHealthy > 100) {
      errors.push(
        `${environment}: minimumHealthyPercent must be between 0 and 100`
      );
    }
    const breaker = configuration.deploymentCircuitBreaker ?? {};
    if (breaker.enable !== true || breaker.rollback !== true) {
      errors.push(
        `${environment}: deployment circuit breaker must be enable=true and rollback=true`
      );
    }
  }
  return { ok: errors.length === 0, errors };
}

export function verifyAutoRemediation({
  ecsText,
  ecsVariablesText,
  albText,
  albVariablesText,
  taskDefJsonText,
  liveStatus = null,
} = {}) {
  const errors = [];
  const checks = {};
  if (typeof taskDefJsonText === 'string') {
    const result = validateTaskDefinitionJson(taskDefJsonText);
    checks.taskDefinitionTemplate = result.ok;
    errors.push(...result.errors);
  } else {
    checks.taskDefinitionTemplate = true;
  }
  if (typeof ecsText === 'string') {
    const health = validateTaskDefinitionTf(ecsText);
    checks.containerHealthCheck = health.ok;
    errors.push(...health.errors);
    const service = validateEcsServiceTf({
      ecsText,
      ecsVariablesText: ecsVariablesText ?? '',
    });
    checks.ecsService = service.ok;
    errors.push(...service.errors);
  } else {
    errors.push('ECS Terraform file is required');
    checks.containerHealthCheck = false;
    checks.ecsService = false;
  }
  if (typeof albText === 'string') {
    const alb = validateAlbTf(albText, albVariablesText ?? '');
    checks.albTargetGroupHealthCheck = alb.ok;
    errors.push(...alb.errors);
  } else {
    errors.push('ALB Terraform file is required');
    checks.albTargetGroupHealthCheck = false;
  }
  if (liveStatus !== null) {
    const live = validateLiveStatus(liveStatus);
    checks.liveStatus = live.ok;
    errors.push(...live.errors);
  } else {
    checks.liveStatus = true;
  }
  return {
    kind: REPORT_KIND,
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    checks,
    errors,
    crashLoopThreshold: CRASH_LOOP_THRESHOLD,
    aggregatorRegistration: STAGE11_AGGREGATOR_REGISTRATION,
  };
}

export function evaluateCrashLoop({
  events = [],
  now = new Date(),
  maxReplacements = CRASH_LOOP_THRESHOLD.maxReplacements,
  windowMinutes = CRASH_LOOP_THRESHOLD.windowMinutes,
} = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return {
      verdict: 'FAIL',
      errors: ['now must be a valid date'],
      alerts: [],
    };
  }
  const windowMs = windowMinutes * 60_000;
  const windowStart = nowDate.getTime() - windowMs;
  let parsedEvents = events;
  if (typeof events === 'string') {
    try {
      parsedEvents = JSON.parse(events);
    } catch (error) {
      return {
        verdict: 'FAIL',
        errors: [`events is not valid JSON: ${error.message}`],
        alerts: [],
      };
    }
  }
  if (!Array.isArray(parsedEvents)) {
    return { verdict: 'FAIL', errors: ['events must be an array'], alerts: [] };
  }
  const errors = [];
  const counts = new Map();
  for (const event of parsedEvents) {
    const stoppedAt = parseDate(event?.stoppedAt);
    if (!stoppedAt) {
      errors.push('every event must have a valid stoppedAt');
      continue;
    }
    if (stoppedAt.getTime() > nowDate.getTime()) continue;
    if (stoppedAt.getTime() < windowStart) continue;
    const key = event.service ?? 'api';
    const entry = counts.get(key) ?? {
      service: key,
      replacements: 0,
      tasks: [],
    };
    entry.replacements += 1;
    entry.tasks.push(event.taskArn ?? `task-${entry.replacements}`);
    counts.set(key, entry);
  }
  const alerts = [];
  for (const entry of counts.values()) {
    if (entry.replacements >= maxReplacements) {
      alerts.push({
        kind: ALERT_KIND,
        service: entry.service,
        replacements: entry.replacements,
        windowMinutes,
        threshold: maxReplacements,
        firedAt: nowDate.toISOString(),
        target: 'incident-response',
        tasks: entry.tasks,
      });
    }
  }
  return {
    kind: ALERT_KIND,
    verdict: alerts.length > 0 ? 'ALERT' : 'OK',
    alerts,
    errors,
    threshold: { maxReplacements, windowMinutes },
    evaluatedAt: nowDate.toISOString(),
  };
}

export function planAssistedAction({
  action,
  target,
  reason,
  approvedBy,
  requestedBy,
  runId = 'local',
  now = new Date(),
  desiredCount,
  previousTaskDefinition,
  flag,
} = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  const errors = [];
  if (!nowDate) errors.push('now must be a valid date');
  if (!ASSISTED_ACTIONS.includes(action)) {
    errors.push(`action must be one of ${ASSISTED_ACTIONS.join(', ')}`);
  }
  if (!ASSISTED_TARGETS.includes(target)) {
    errors.push(`target must be one of ${ASSISTED_TARGETS.join(', ')}`);
  }
  if (typeof reason !== 'string' || reason.trim() === '') {
    errors.push('reason is required for the audit trail');
  }
  if (typeof approvedBy !== 'string' || approvedBy.trim() === '') {
    errors.push('approvedBy is required for the audit trail');
  }
  if (typeof requestedBy !== 'string' || requestedBy.trim() === '') {
    errors.push('requestedBy is required for the audit trail');
  }
  let normalizedDesiredCount = null;
  let normalizedFlag = null;
  const steps = [];
  if (action === 'rollback') {
    if (
      typeof previousTaskDefinition !== 'string' ||
      previousTaskDefinition.trim() === ''
    ) {
      errors.push('rollback requires previousTaskDefinition');
    } else {
      steps.push({
        tool: 'aws',
        command: 'ecs update-service',
        cluster: `project-one-${target === 'production' ? 'prod' : target}`,
        service: 'api',
        taskDefinition: previousTaskDefinition.trim(),
        deploymentConfiguration:
          'deploymentCircuitBreaker={enable=true,rollback=true},maximumPercent=200,minimumHealthyPercent=100',
      });
    }
  } else if (action === 'force-scale') {
    normalizedDesiredCount = Number(desiredCount);
    if (
      !Number.isInteger(normalizedDesiredCount) ||
      normalizedDesiredCount < MIN_DESIRED_COUNT ||
      normalizedDesiredCount > MAX_DESIRED_COUNT
    ) {
      errors.push(
        `force-scale requires an integer desiredCount between ${MIN_DESIRED_COUNT} and ${MAX_DESIRED_COUNT}`
      );
    } else {
      steps.push({
        tool: 'aws',
        command: 'ecs update-service',
        cluster: `project-one-${target === 'production' ? 'prod' : target}`,
        service: 'api',
        desiredCount: normalizedDesiredCount,
      });
    }
  } else if (action === 'flag-off') {
    normalizedFlag =
      typeof flag === 'string' && flag.trim() !== '' ? flag.trim() : 'all';
    if (
      normalizedFlag !== 'all' &&
      !/^FEATURE_[A-Z0-9_]+$/.test(normalizedFlag)
    ) {
      errors.push('flag must be "all" or a FEATURE_<NAME> flag');
    } else {
      steps.push(
        {
          tool: 'aws',
          command: 'ecs register-task-definition',
          note: 'new revision with container environment FEATURE_FLAGS="{}" (all flags OFF, fail-closed)',
          flag: normalizedFlag,
        },
        {
          tool: 'aws',
          command: 'ecs update-service',
          cluster: `project-one-${target === 'production' ? 'prod' : target}`,
          service: 'api',
          note: 'point service to the FEATURE_FLAGS="{}" revision',
        }
      );
    }
  }
  const approved = errors.length === 0;
  return {
    kind: ASSISTED_KIND,
    verdict: approved ? 'PASS' : 'FAIL',
    errors,
    audit: {
      action: action ?? null,
      target: target ?? null,
      reason: reason ?? null,
      approvedBy: approvedBy ?? null,
      requestedBy: requestedBy ?? null,
      runId,
      requestedAt: nowDate ? nowDate.toISOString() : null,
      dispatchOnly: true,
      source: 'workflow_dispatch',
    },
    plan: {
      flag: normalizedFlag,
      desiredCount: normalizedDesiredCount,
      steps,
      executionStatus: approved ? 'planned' : 'rejected',
    },
  };
}

function writeReport(outPath, report) {
  if (!outPath) return;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
}

function runVerify(args) {
  const read = (argName, defaultPath) => {
    if (args[argName] === undefined) {
      const file = defaultPath;
      return fs.existsSync(file) ? readText(file) : undefined;
    }
    if (args[argName] === true) return undefined;
    return readText(args[argName]);
  };
  let liveStatus = null;
  if (args.status && args.status !== true) {
    try {
      liveStatus = JSON.parse(readText(args.status));
    } catch (error) {
      console.error(`Cannot read status ${args.status}: ${error.message}`);
      return { code: 2, error: error.message };
    }
  }
  const report = verifyAutoRemediation({
    ecsText: read('ecs-tf', DEFAULT_PATHS.ecsTf),
    ecsVariablesText: read('ecs-vars', DEFAULT_PATHS.ecsVars),
    albText: read('alb-tf', DEFAULT_PATHS.albTf),
    albVariablesText: read('alb-vars', DEFAULT_PATHS.albVars),
    taskDefJsonText: read('task-def', DEFAULT_PATHS.taskDefJson),
    liveStatus,
  });
  writeReport(args.out || 'stage11-reports/auto-remediation.json', report);
  console.log(
    `ECS auto-remediation ${report.verdict} (${report.errors.length} error(s))`
  );
  return { code: report.verdict === 'PASS' ? 0 : 1, report };
}

function runAlert(args) {
  const nowDate = args.now ? parseDate(args.now) : new Date();
  if (args.now && !nowDate) {
    console.error(`Invalid --now value: ${args.now}`);
    return { code: 2, error: 'invalid now' };
  }
  let events;
  try {
    events = JSON.parse(readText(args.events));
  } catch (error) {
    console.error(`Cannot read events ${args.events}: ${error.message}`);
    return { code: 2, error: error.message };
  }
  if (args['threshold-max']) {
    const maxReplacements = Number(args['threshold-max']);
    if (!Number.isFinite(maxReplacements) || maxReplacements <= 0) {
      console.error(`Invalid --threshold-max value: ${args['threshold-max']}`);
      return { code: 2, error: 'invalid threshold-max' };
    }
  }
  if (args['threshold-window']) {
    const windowMinutes = Number(args['threshold-window']);
    if (!Number.isFinite(windowMinutes) || windowMinutes <= 0) {
      console.error(
        `Invalid --threshold-window value: ${args['threshold-window']}`
      );
      return { code: 2, error: 'invalid threshold-window' };
    }
  }
  const report = evaluateCrashLoop({
    events,
    now: nowDate,
    maxReplacements: args['threshold-max']
      ? Number(args['threshold-max'])
      : CRASH_LOOP_THRESHOLD.maxReplacements,
    windowMinutes: args['threshold-window']
      ? Number(args['threshold-window'])
      : CRASH_LOOP_THRESHOLD.windowMinutes,
  });
  if (report.verdict === 'FAIL') {
    console.error(report.errors.join('; '));
    return { code: 2, error: report.errors.join('; ') };
  }
  writeReport(args.out || 'stage11-reports/crash-loop-alert.json', report);
  console.log(
    `Crash-loop check ${report.verdict} (${report.alerts.length} alert(s))`
  );
  return { code: report.verdict === 'ALERT' ? 1 : 0, report };
}

function runAssisted(args) {
  const nowDate = args.now ? parseDate(args.now) : new Date();
  if (args.now && !nowDate) {
    console.error(`Invalid --now value: ${args.now}`);
    return { code: 2, error: 'invalid now' };
  }
  const report = planAssistedAction({
    action: args.action,
    target: args.target,
    reason: args.reason,
    approvedBy: args['approved-by'],
    requestedBy: args['requested-by'],
    runId: args['run-id'] || 'local',
    now: nowDate,
    desiredCount: args['desired-count'],
    previousTaskDefinition: args['previous-task-definition'],
    flag: args.flag,
  });
  const outPath =
    args.out ||
    `stage11-reports/assisted-action-${args.action || 'invalid'}.json`;
  try {
    writeReport(outPath, report);
  } catch (error) {
    console.error(`Cannot write audit report ${outPath}: ${error.message}`);
    return { code: 2, error: error.message };
  }
  if (report.verdict === 'FAIL') {
    console.error(report.errors.join('; '));
    return { code: 1, report };
  }
  console.log(
    `Assisted action ${report.audit.action} (${report.audit.target}) plan OK; audit written to ${outPath}`
  );
  return { code: 0, report };
}

function main(argv) {
  const [subcommand, ...rest] = argv;
  const args = parseArgs(rest);
  let result;
  try {
    if (subcommand === 'verify') result = runVerify(args);
    else if (subcommand === 'alert') result = runAlert(args);
    else if (subcommand === 'assisted') result = runAssisted(args);
    else {
      console.error(
        'Usage: stage11-auto-remediation.mjs <verify|alert|assisted> [options]'
      );
      return 2;
    }
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  return result.code;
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
