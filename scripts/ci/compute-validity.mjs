#!/usr/bin/env node

// ============================================================================
// compute-validity.mjs — Compute validity check (Stage 11).
// Change `cd-stage11-compute-validity`.
// ============================================================================
// Verifica:
//   - Node/AMI: EKS Auto Mode <= 21 dias; managed node groups con AMI parcheada.
//     En ECS Fargate no hay nodos EKS/managed -> regla N/A explicita
//     (proposal: BLOCKING condicional; con Fargate pasa a conditional-ADVISORY).
//   - Task retirement (AWS Health): alerta cuando hay evento de retiro de tasks.
//   - Tasks standalone: no viven mas de `maxStandaloneTaskHours` (default 24).
//   - Reemplazo de tasks de servicio: tasks con task definition vieja drenan
//     dentro de `maxOldTaskDrainMinutes` (default 60); tasks de servicio
//     inexistente/inactivo son huerfanas.
//
// Uso:
//   node scripts/ci/compute-validity.mjs check --input <json> \
//     [--now ISO] [--out stage11-reports/compute-validity-report.json] \
//     [--max-standalone-hours 24] [--max-old-drain-minutes 60]
//
// Exit: 0 PASS; 1 FAIL; 2 uso/lectura/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';

export const REPORT_KIND = 'stage11-compute-validity';
export const ALERT_KIND = 'stage11-compute-validity-alert';
export const DEFAULT_OUT_PATH = 'stage11-reports/compute-validity-report.json';
export const EKS_AUTO_MAX_NODE_AGE_DAYS = 21;
export const DEFAULT_MAX_STANDALONE_TASK_HOURS = 24;
export const DEFAULT_MAX_OLD_TASK_DRAIN_MINUTES = 60;
export const RETIREMENT_WINDOW_HOURS = 24;
export const PLATFORMS = ['ecs-fargate', 'eks-auto', 'managed'];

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
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value !== 'string' || value.trim() === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function isPositiveNumber(value) {
  return Number.isFinite(value) && value > 0;
}

function dateField(value) {
  if (typeof value === 'number') return parseDate(value);
  return parseDate(value);
}

// ---------------------------------------------------------------------------
// Node/AMI validity (task 1.2)
// ---------------------------------------------------------------------------
export function evaluateNodes({
  platform,
  nodes = [],
  latestPatchedAmiId,
  now = new Date(),
} = {}) {
  const errors = [];
  const violations = [];
  const nowDate = now instanceof Date ? now : parseDate(now);
  let checked = 0;
  if (!nowDate) {
    return {
      status: 'FAIL',
      rule: null,
      advisory: false,
      checked: 0,
      violations: [],
      errors: ['now must be a valid date'],
    };
  }
  if (!PLATFORMS.includes(platform)) {
    return {
      status: 'FAIL',
      rule: null,
      advisory: false,
      checked: 0,
      violations: [],
      errors: [`platform must be one of ${PLATFORMS.join(', ')}`],
    };
  }
  if (!Array.isArray(nodes)) {
    return {
      status: 'FAIL',
      rule: null,
      advisory: false,
      checked: 0,
      violations: [],
      errors: ['nodes must be an array'],
    };
  }

  if (platform === 'ecs-fargate') {
    const nonFargate = nodes.filter(
      (node) => !node || (node && node.runtime !== 'ecs-fargate')
    );
    if (nonFargate.length > 0) {
      errors.push(
        'platform ecs-fargate cannot have EKS/managed nodes; use platform eks-auto or managed'
      );
    }
    return {
      status: errors.length > 0 ? 'FAIL' : 'N/A',
      rule: 'ECS Fargate has no EKS Auto Mode or managed node groups: node/AMI age check is N/A (conditional-ADVISORY)',
      advisory: errors.length === 0,
      checked: 0,
      violations,
      errors,
    };
  }

  if (platform === 'managed') {
    if (
      typeof latestPatchedAmiId !== 'string' ||
      latestPatchedAmiId.trim() === ''
    ) {
      errors.push('latestPatchedAmiId is required for managed node groups');
    }
  }

  nodes.forEach((node, index) => {
    const label = `nodes[${index}]`;
    if (!node || typeof node !== 'object' || Array.isArray(node)) {
      errors.push(`${label} must be an object`);
      return;
    }
    const nodeId =
      typeof node.id === 'string' && node.id.trim() !== ''
        ? node.id
        : typeof node.name === 'string' && node.name.trim() !== ''
          ? node.name
          : '';
    if (nodeId === '') {
      errors.push(`${label} must have an id`);
      return;
    }
    const runtime = node.runtime ?? platform;
    if (runtime !== platform) {
      errors.push(
        `${label} runtime ${runtime} does not match platform ${platform}`
      );
      return;
    }
    checked += 1;

    if (platform === 'eks-auto') {
      const createdAt = dateField(node.createdAt ?? node.startTime);
      if (!createdAt) {
        errors.push(`${label} (${nodeId}) has an invalid createdAt`);
        return;
      }
      if (createdAt.getTime() > nowDate.getTime()) {
        errors.push(`${label} (${nodeId}) createdAt cannot be in the future`);
        return;
      }
      const ageDays = round2(
        (nowDate.getTime() - createdAt.getTime()) / 86_400_000
      );
      if (ageDays > EKS_AUTO_MAX_NODE_AGE_DAYS) {
        violations.push({
          type: 'node-age-exceeded',
          nodeId,
          runtime: 'eks-auto',
          ageDays,
          thresholdDays: EKS_AUTO_MAX_NODE_AGE_DAYS,
        });
      }
    } else {
      const amiId = typeof node.amiId === 'string' ? node.amiId.trim() : '';
      if (amiId === '') {
        errors.push(`${label} (${nodeId}) must record amiId`);
        return;
      }
      if (
        typeof latestPatchedAmiId === 'string' &&
        latestPatchedAmiId.trim() !== '' &&
        amiId !== latestPatchedAmiId.trim()
      ) {
        violations.push({
          type: 'ami-not-patched',
          nodeId,
          runtime: 'managed',
          amiId,
          expectedAmiId: latestPatchedAmiId.trim(),
          threshold:
            'managed node groups require the latest patched AMI deployed by you',
        });
      }
    }
  });

  const status = errors.length > 0 || violations.length > 0 ? 'FAIL' : 'PASS';
  const rule =
    platform === 'eks-auto'
      ? `EKS Auto Mode node age must be <= ${EKS_AUTO_MAX_NODE_AGE_DAYS} days`
      : 'Managed node groups must run the latest patched AMI';
  return {
    status,
    rule,
    advisory: false,
    checked,
    violations,
    errors,
  };
}

// ---------------------------------------------------------------------------
// Task retirement events (AWS Health) (task 1.3)
// ---------------------------------------------------------------------------
export function isRetirementEvent(event) {
  if (!event || typeof event !== 'object') return false;
  const code = String(
    event.eventTypeCode ?? event.eventType ?? event.eventCode ?? ''
  );
  if (!/TASK_RETIREMENT|TASK_RETIRE|RETIREMENT/i.test(code)) return false;
  const service = String(event.service ?? '');
  if (service !== '' && !/ECS|FARGATE/i.test(service)) return false;
  return true;
}

export function evaluateRetirementEvents({
  events = [],
  now = new Date(),
  windowHours = RETIREMENT_WINDOW_HOURS,
} = {}) {
  const errors = [];
  const alerts = [];
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return {
      status: 'FAIL',
      alerts: [],
      checked: 0,
      windowHours,
      errors: ['now must be a valid date'],
    };
  }
  if (!isPositiveNumber(windowHours)) {
    errors.push('windowHours must be > 0');
  }
  if (!Array.isArray(events)) {
    return {
      status: 'FAIL',
      alerts: [],
      checked: 0,
      windowHours,
      errors: ['events must be an array'],
    };
  }
  const windowStart =
    nowDate.getTime() -
    (isPositiveNumber(windowHours) ? windowHours : 0) * 3_600_000;
  let checked = 0;
  events.forEach((event, index) => {
    const label = `events[${index}]`;
    if (!event || typeof event !== 'object' || Array.isArray(event)) {
      errors.push(`${label} must be an object`);
      return;
    }
    if (!isRetirementEvent(event)) return;
    checked += 1;
    const start = dateField(
      event.startTime ?? event.startDate ?? event.creationTime
    );
    const end = dateField(
      event.endTime ?? event.endDate ?? event.startTime ?? event.startDate
    );
    if (!start) {
      errors.push(`${label} has an invalid startTime`);
      return;
    }
    if (!end) {
      errors.push(`${label} has an invalid endTime`);
      return;
    }
    if (start.getTime() > end.getTime()) {
      errors.push(`${label} startTime cannot be after endTime`);
      return;
    }
    if (end.getTime() < windowStart) return;
    const code = String(
      event.eventTypeCode ?? event.eventType ?? event.eventCode ?? ''
    );
    alerts.push({
      kind: ALERT_KIND,
      target: 'incident-response',
      severity: event.severity ?? 'high',
      eventTypeCode: code,
      service: event.service ?? 'ECS',
      eventArn: event.eventArn ?? null,
      startTime: start.toISOString(),
      endTime: end.toISOString(),
      description: event.eventDescription ?? event.description ?? '',
      reason: 'Fargate task retirement event: verify service task replacement',
    });
  });
  alerts.sort((a, b) => a.startTime.localeCompare(b.startTime));
  const status =
    errors.length > 0 ? 'FAIL' : alerts.length > 0 ? 'ALERT' : 'PASS';
  return { status, alerts, checked, windowHours, errors };
}

// ---------------------------------------------------------------------------
// Standalone task lifetime + service task replacement (task 1.4)
// ---------------------------------------------------------------------------
function serviceNameOf(service) {
  if (!service || typeof service !== 'object') return '';
  if (typeof service.name === 'string' && service.name.trim() !== '') {
    return service.name;
  }
  if (
    typeof service.serviceName === 'string' &&
    service.serviceName.trim() !== ''
  ) {
    return service.serviceName;
  }
  if (typeof service.serviceArn === 'string') {
    return service.serviceArn.split('/').pop() || '';
  }
  return '';
}

export function evaluateTasks({
  services = [],
  tasks = [],
  now = new Date(),
  maxStandaloneTaskHours = DEFAULT_MAX_STANDALONE_TASK_HOURS,
  maxOldTaskDrainMinutes = DEFAULT_MAX_OLD_TASK_DRAIN_MINUTES,
} = {}) {
  const errors = [];
  const violations = [];
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return {
      status: 'FAIL',
      violations: [],
      errors: ['now must be a valid date'],
      counts: { standalone: 0, service: 0 },
    };
  }
  if (!isPositiveNumber(maxStandaloneTaskHours)) {
    errors.push('maxStandaloneTaskHours must be > 0');
  }
  if (!isPositiveNumber(maxOldTaskDrainMinutes)) {
    errors.push('maxOldTaskDrainMinutes must be > 0');
  }
  if (!Array.isArray(services)) {
    errors.push('services must be an array');
  }
  if (!Array.isArray(tasks)) {
    errors.push('tasks must be an array');
  }
  if (errors.length > 0) {
    return {
      status: 'FAIL',
      violations,
      errors,
      counts: { standalone: 0, service: 0 },
    };
  }

  const serviceMap = new Map();
  services.forEach((service, index) => {
    const name = serviceNameOf(service);
    if (name === '') {
      errors.push(`services[${index}] must have a name`);
      return;
    }
    serviceMap.set(name, {
      name,
      status: service.status ?? 'ACTIVE',
      desiredCount: service.desiredCount,
      runningCount: service.runningCount,
      taskDefinition:
        service.taskDefinition ?? service.taskDefinitionArn ?? null,
    });
  });

  let standalone = 0;
  let serviceTaskCount = 0;
  tasks.forEach((task, index) => {
    const label = `tasks[${index}]`;
    if (!task || typeof task !== 'object' || Array.isArray(task)) {
      errors.push(`${label} must be an object`);
      return;
    }
    const taskArn =
      typeof task.taskArn === 'string' && task.taskArn.trim() !== ''
        ? task.taskArn
        : typeof task.id === 'string' && task.id.trim() !== ''
          ? task.id
          : '';
    if (taskArn === '') {
      errors.push(`${label} must have a taskArn`);
      return;
    }
    if (typeof task.group !== 'string' || task.group.trim() === '') {
      errors.push(`task ${taskArn} must record group`);
      return;
    }
    const startedAt = dateField(
      task.startedAt ?? task.createdAt ?? task.startTime
    );
    if (!startedAt) {
      errors.push(`task ${taskArn} has an invalid startedAt`);
      return;
    }
    if (startedAt.getTime() > nowDate.getTime()) {
      errors.push(`task ${taskArn} startedAt cannot be in the future`);
      return;
    }

    if (task.group.startsWith('service:')) {
      serviceTaskCount += 1;
      const serviceName = task.group.slice('service:'.length);
      const service = serviceMap.get(serviceName);
      if (!service) {
        violations.push({
          type: 'orphan-service-task',
          taskArn,
          service: serviceName,
          reason:
            'task belongs to a service that does not exist in the cluster',
        });
        return;
      }
      if (service.status !== 'ACTIVE') {
        violations.push({
          type: 'orphan-service-task',
          taskArn,
          service: serviceName,
          status: service.status,
          reason: 'task belongs to a service that is not ACTIVE',
        });
        return;
      }
      const taskDef = task.taskDefinitionArn ?? task.taskDefinition ?? null;
      if (
        service.taskDefinition &&
        taskDef &&
        taskDef !== service.taskDefinition
      ) {
        const ageMinutes = round2(
          (nowDate.getTime() - startedAt.getTime()) / 60_000
        );
        if (ageMinutes > maxOldTaskDrainMinutes) {
          violations.push({
            type: 'stale-service-task',
            taskArn,
            service: serviceName,
            taskDefinitionArn: taskDef,
            currentTaskDefinition: service.taskDefinition,
            ageMinutes,
            thresholdMinutes: maxOldTaskDrainMinutes,
            reason:
              'old task definition task was not replaced within the drain threshold',
          });
        }
      }
    } else {
      standalone += 1;
      const ageHours = round2(
        (nowDate.getTime() - startedAt.getTime()) / 3_600_000
      );
      if (ageHours > maxStandaloneTaskHours) {
        violations.push({
          type: 'standalone-lifetime-exceeded',
          taskArn,
          group: task.group,
          ageHours,
          thresholdHours: maxStandaloneTaskHours,
        });
      }
    }
  });

  return {
    status: errors.length > 0 || violations.length > 0 ? 'FAIL' : 'PASS',
    violations,
    errors,
    counts: {
      standalone,
      service: serviceTaskCount,
    },
    limits: {
      maxStandaloneTaskHours,
      maxOldTaskDrainMinutes,
    },
  };
}

// ---------------------------------------------------------------------------
// Combined check
// ---------------------------------------------------------------------------
export function checkComputeValidity(input, options = {}) {
  const now = options.now ?? new Date();
  const nowDate = now instanceof Date ? now : parseDate(now);
  const maxStandaloneTaskHours =
    options.maxStandaloneTaskHours ?? DEFAULT_MAX_STANDALONE_TASK_HOURS;
  const maxOldTaskDrainMinutes =
    options.maxOldTaskDrainMinutes ?? DEFAULT_MAX_OLD_TASK_DRAIN_MINUTES;

  if (!nowDate) {
    return {
      kind: REPORT_KIND,
      generatedAt: null,
      verdict: 'FAIL',
      platform: null,
      environment: null,
      conditional: 'BLOCKING',
      checks: {},
      alerts: [],
      violations: [],
      errors: ['now must be a valid date'],
      gaps: [],
      limits: {},
      spikeDecision: null,
    };
  }

  const errors = [];
  const gaps = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {
      kind: REPORT_KIND,
      generatedAt: nowDate.toISOString(),
      verdict: 'FAIL',
      platform: null,
      environment: null,
      conditional: 'BLOCKING',
      checks: {},
      alerts: [],
      violations: [],
      errors: ['input must be an object'],
      gaps: [],
      limits: {
        eksAutoMaxNodeAgeDays: EKS_AUTO_MAX_NODE_AGE_DAYS,
        maxStandaloneTaskHours,
        maxOldTaskDrainMinutes,
        retirementWindowHours: RETIREMENT_WINDOW_HOURS,
      },
      spikeDecision: null,
    };
  }
  const platform = input.platform;
  // platform validity is enforced inside evaluateNodes (single source of truth).
  if (
    input.environment !== undefined &&
    (typeof input.environment !== 'string' || input.environment.trim() === '')
  ) {
    errors.push('environment must be a non-empty string when provided');
  }
  const nodes = input.nodes ?? [];
  const services = input.services ?? [];
  const tasks = input.tasks ?? [];
  const healthEvents = input.healthEvents ?? [];
  const healthEventsAvailable = input.healthEventsAvailable !== false;

  const nodeResult = evaluateNodes({
    platform,
    nodes,
    latestPatchedAmiId: input.latestPatchedAmiId,
    now: nowDate,
  });
  const tasksResult = evaluateTasks({
    services,
    tasks,
    now: nowDate,
    maxStandaloneTaskHours,
    maxOldTaskDrainMinutes,
  });

  let retirementResult;
  if (!healthEventsAvailable) {
    retirementResult = {
      status: 'N/A',
      alerts: [],
      checked: 0,
      windowHours: RETIREMENT_WINDOW_HOURS,
      rule: 'AWS Health API unavailable: task retirement alert not evaluated',
      errors: [],
    };
    gaps.push(
      `health-api-unavailable: ${input.healthEventsError || 'describe-events failed'}`
    );
  } else {
    retirementResult = evaluateRetirementEvents({
      events: healthEvents,
      now: nowDate,
    });
  }

  const allErrors = [
    ...errors,
    ...nodeResult.errors,
    ...tasksResult.errors,
    ...retirementResult.errors,
  ];
  const violations = [...nodeResult.violations, ...tasksResult.violations];
  const alerts = retirementResult.alerts ?? [];
  const verdict =
    allErrors.length > 0 ||
    violations.length > 0 ||
    alerts.length > 0 ||
    nodeResult.status === 'FAIL' ||
    tasksResult.status === 'FAIL' ||
    retirementResult.status === 'FAIL'
      ? 'FAIL'
      : 'PASS';
  const conditional =
    platform === 'ecs-fargate'
      ? 'ADVISORY (N/A: ECS Fargate, no EKS/managed nodes)'
      : 'BLOCKING';

  return {
    kind: REPORT_KIND,
    generatedAt: nowDate.toISOString(),
    environment: input.environment ?? null,
    platform,
    conditional,
    verdict,
    checks: {
      nodes: nodeResult,
      retirement: retirementResult,
      tasks: tasksResult,
    },
    alerts,
    violations,
    errors: allErrors,
    gaps,
    limits: {
      eksAutoMaxNodeAgeDays: EKS_AUTO_MAX_NODE_AGE_DAYS,
      maxStandaloneTaskHours,
      maxOldTaskDrainMinutes,
      retirementWindowHours: RETIREMENT_WINDOW_HOURS,
    },
    spikeDecision: {
      platform: 'ecs-fargate',
      nodeCheck:
        'N/A on ECS Fargate; EKS Auto Mode (<=21 days) and managed node groups (patched AMI) implemented conditionally for future adoption',
    },
  };
}

function readJson(filePath, label) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read ${label} ${filePath}: ${error.message}`);
  }
}

function writeReport(outPath, report) {
  if (!outPath) return;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
}

function parsePositiveArg(value, name) {
  if (value === true) {
    throw new Error(`${name} requires a value`);
  }
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) {
    throw new Error(`${name} must be a positive number`);
  }
  return number;
}

function main(argv) {
  const [subcommand, ...rest] = argv;
  const args = parseArgs(rest);
  const nowDate = args.now ? parseDate(args.now) : new Date();
  if (args.now && !nowDate) {
    console.error(`Invalid --now value: ${args.now}`);
    return 2;
  }
  if (subcommand !== 'check') {
    console.error(
      'Usage: compute-validity.mjs check --input <json> [--now ISO] [--out path]'
    );
    return 2;
  }
  if (!args.input || args.input === true) {
    console.error(
      'Usage: compute-validity.mjs check --input <json> [--now ISO] [--out path]'
    );
    return 2;
  }
  let input;
  try {
    input = readJson(args.input, 'input');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  let options;
  try {
    options = {
      now: nowDate,
      maxStandaloneTaskHours:
        args['max-standalone-hours'] !== undefined
          ? parsePositiveArg(
              args['max-standalone-hours'],
              '--max-standalone-hours'
            )
          : undefined,
      maxOldTaskDrainMinutes:
        args['max-old-drain-minutes'] !== undefined
          ? parsePositiveArg(
              args['max-old-drain-minutes'],
              '--max-old-drain-minutes'
            )
          : undefined,
    };
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const report = checkComputeValidity(input, options);
  try {
    writeReport(args.out || DEFAULT_OUT_PATH, report);
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  console.log(
    `Compute validity ${report.verdict} (platform ${report.platform}, ${report.violations.length} violation(s), ${report.alerts.length} alert(s), ${report.errors.length} error(s))`
  );
  return report.verdict === 'PASS' ? 0 : 1;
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
