#!/usr/bin/env node

// ============================================================================
// stage10-traffic-router.mjs — Router de trafico para pesos reales Stage 10
// (change `cd-stage10-traffic-router`).
// ============================================================================
// Reglas:
//   1. ALB es el path bloqueante por defecto (D1): AWS LB Controller >= 1.1.5,
//      IP mode, --aws-region y permisos ELB de lectura. Si falta cualquiera
//      (o el target group no esta healthy) -> FAIL fail-closed.
//   2. Gateway API es advisory hasta/desde la decision ALB vs Gateway API
//      (ADR-0001, D2): con la decision cerrada como ALB, gateway-api emite
//      ADVISORY (exit 0). Solo un ADR aceptado que seleccione gateway-api lo
//      vuelve bloqueante (exige gatewayReady=true).
//   3. El router verifica permisos ELB de lectura (DescribeTargetGroups +
//      DescribeTargetHealth) y target group healthy (D3).
//   4. Sin router configurado, el canary corre en modo best-effort por
//      replica y se documenta (N/A, exit 0) (D4).
//   5. La decision ALB vs Gateway API esta en
//      `docs/adr/ADR-0001-stage10-traffic-router.md` (D5, spike).
//
// Uso:
//   node scripts/ci/stage10-traffic-router.mjs \
//     [--router auto|alb|gateway-api|none] \
//     [--alb-status <archivo-o-json>] [--gateway-ready true|false] \
//     [--adr docs/adr/ADR-0001-stage10-traffic-router.md] \
//     [--now <iso>] [--out stage10-reports/traffic-router.json]
// Exit 0 PASS / N/A / ADVISORY, 1 FAIL, 2 error de uso/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPORT_KIND = 'stage10-traffic-router';
export const MIN_AWS_LB_CONTROLLER_VERSION = '1.1.5';
export const ROUTER_MODES = ['auto', 'alb', 'gateway-api', 'none'];
export const REQUIRED_ELB_PERMISSIONS = [
  'elasticloadbalancing:DescribeTargetGroups',
  'elasticloadbalancing:DescribeTargetHealth',
];
export const DEFAULT_ADR_PATH = 'docs/adr/ADR-0001-stage10-traffic-router.md';

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toBool(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  const text = normalizeText(value).toLowerCase();
  if (text === 'true') return true;
  if (text === 'false') return false;
  return fallback;
}

/** Compara versiones semver simples. Devuelve -1 / 0 / 1. */
export function compareVersions(a, b) {
  const left = normalizeText(a).replace(/^v/i, '').split('.').map(Number);
  const right = normalizeText(b).replace(/^v/i, '').split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    const l = Number.isFinite(left[i]) ? left[i] : 0;
    const r = Number.isFinite(right[i]) ? right[i] : 0;
    if (l > r) return 1;
    if (l < r) return -1;
  }
  return 0;
}

function normalizePermissions(permissions) {
  const granted = new Set();
  if (Array.isArray(permissions)) {
    for (const item of permissions) {
      const text = normalizeText(item);
      if (text) granted.add(text);
    }
  } else if (isPlainObject(permissions)) {
    for (const [key, value] of Object.entries(permissions)) {
      if (value === true || value === 'true') granted.add(key);
    }
  }
  return granted;
}

/**
 * Verifica ALB (D1, D3): AWS LB Controller >= 1.1.5, IP mode, --aws-region,
 * permisos ELB de lectura y target group healthy. Fail-closed.
 */
export function validateAlbController(status = null) {
  const errors = [];
  const checks = {
    version: false,
    ipMode: false,
    awsRegion: false,
    elbPermissions: false,
    targetGroupHealthy: false,
  };
  if (!isPlainObject(status)) {
    return {
      ok: false,
      errors: [
        'alb-status ausente o invalido: no se puede verificar el AWS LB Controller (fail-closed)',
      ],
      checks,
      controllerVersion: null,
      awsRegion: null,
      targetGroup: null,
    };
  }
  const rawVersion = normalizeText(status.controllerVersion);
  const versionValid = /^v?\d+\.\d+\.\d+$/.test(rawVersion);
  const controllerVersion = versionValid ? rawVersion.replace(/^v/i, '') : null;
  if (!versionValid) {
    errors.push(
      `AWS LB Controller sin version valida (se espera >= ${MIN_AWS_LB_CONTROLLER_VERSION}, fail-closed)`
    );
  } else if (
    compareVersions(controllerVersion, MIN_AWS_LB_CONTROLLER_VERSION) < 0
  ) {
    errors.push(
      `AWS LB Controller ${controllerVersion} < ${MIN_AWS_LB_CONTROLLER_VERSION} (version minima requerida, fail-closed)`
    );
  } else {
    checks.version = true;
  }

  const targetType = normalizeText(status.targetType).toLowerCase();
  if (targetType !== 'ip') {
    errors.push(
      `ALB targetType debe ser "ip" (IP mode requerido; encontrado "${targetType || '(vacío)'}", fail-closed)`
    );
  } else {
    checks.ipMode = true;
  }

  const awsRegion = normalizeText(status.awsRegion);
  if (!awsRegion) {
    errors.push(
      'ALB sin --aws-region: el controller requiere la region para descubrir el target group (fail-closed)'
    );
  } else {
    checks.awsRegion = true;
  }

  const granted = normalizePermissions(status.permissions);
  const missingPermissions = REQUIRED_ELB_PERMISSIONS.filter(
    (permission) =>
      !granted.has(permission) &&
      !granted.has(permission.replace('elasticloadbalancing:', 'elbv2:'))
  );
  if (missingPermissions.length > 0) {
    errors.push(
      `ALB controller sin permisos ELB de lectura: faltan ${missingPermissions.join(', ')} (fail-closed)`
    );
  } else {
    checks.elbPermissions = true;
  }

  const targetGroup = isPlainObject(status.targetGroup)
    ? status.targetGroup
    : null;
  if (!targetGroup) {
    errors.push(
      'ALB sin targetGroup: no se puede verificar la salud del target group (fail-closed)'
    );
  } else {
    const state = normalizeText(targetGroup.state).toLowerCase();
    const healthyTargets = Number(targetGroup.healthyTargets);
    const totalTargets = Number(targetGroup.totalTargets);
    const countsProvided =
      targetGroup.healthyTargets !== undefined &&
      targetGroup.totalTargets !== undefined;
    const healthyByCounts =
      Number.isFinite(healthyTargets) &&
      Number.isFinite(totalTargets) &&
      totalTargets > 0 &&
      healthyTargets === totalTargets;
    const healthyOk = countsProvided
      ? healthyByCounts && (state === '' || state === 'healthy')
      : state === 'healthy';
    if (!healthyOk) {
      errors.push(
        `target group no healthy: state="${state || '(vacío)'}", healthy=${targetGroup.healthyTargets ?? '?'}/${targetGroup.totalTargets ?? '?'} (fail-closed)`
      );
    } else {
      checks.targetGroupHealthy = true;
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    checks,
    controllerVersion,
    awsRegion: awsRegion || null,
    targetGroup: targetGroup
      ? {
          arn: normalizeText(targetGroup.arn) || null,
          state: normalizeText(targetGroup.state) || null,
          healthyTargets: Number.isFinite(Number(targetGroup.healthyTargets))
            ? Number(targetGroup.healthyTargets)
            : null,
          totalTargets: Number.isFinite(Number(targetGroup.totalTargets))
            ? Number(targetGroup.totalTargets)
            : null,
        }
      : null,
  };
}

/**
 * Parsea el estado de la decision ALB vs Gateway API desde el ADR (D5):
 * requiere `Status: Accepted` y `Decision: ALB | Gateway API`.
 */
export function evaluateAdrStatus({ adrText = '' } = {}) {
  const text = String(adrText ?? '');
  const statusMatch = /^\s*[-*]?\s*Status\s*:\s*(.+)$/im.exec(text);
  const decisionMatch = /^\s*[-*]?\s*Decision\s*:\s*(.+)$/im.exec(text);
  const status = statusMatch ? normalizeText(statusMatch[1]).toLowerCase() : '';
  const decisionRaw = decisionMatch
    ? normalizeText(decisionMatch[1]).toLowerCase()
    : '';
  let selected = null;
  if (decisionRaw.includes('gateway')) selected = 'gateway-api';
  else if (decisionRaw === 'alb' || decisionRaw.includes('alb'))
    selected = 'alb';
  const accepted = status === 'accepted';
  return {
    closed: accepted && selected !== null,
    status: status || null,
    selected,
  };
}

/**
 * Evalua el gate completo segun el router (D1-D4).
 */
export function evaluateGate({
  router = 'auto',
  albStatus = null,
  adrText = '',
  gatewayReady = false,
  now = new Date(),
} = {}) {
  const generatedAt =
    (now instanceof Date ? now : new Date(now)).toISOString?.() ??
    new Date().toISOString();
  const requested = normalizeText(router).toLowerCase() || 'auto';
  const errors = [];
  const warnings = [];
  const adr = evaluateAdrStatus({ adrText });
  if (!ROUTER_MODES.includes(requested)) {
    errors.push(
      `router invalido: "${router}" (se espera ${ROUTER_MODES.join(' | ')}, fail-closed)`
    );
    return {
      version: 1,
      kind: REPORT_KIND,
      generatedAt,
      verdict: 'FAIL',
      status: 'FAIL',
      router: { requested, mode: null },
      adr,
      alb: null,
      gateway: null,
      bestEffort: null,
      warnings,
      errors,
    };
  }

  let mode = requested;
  if (mode === 'auto') {
    if (albStatus !== null && albStatus !== undefined && albStatus !== '') {
      mode = 'alb';
    } else {
      mode = 'none';
    }
  }

  const base = {
    version: 1,
    kind: REPORT_KIND,
    generatedAt,
    router: { requested, mode },
    adr,
    warnings,
    errors,
  };

  if (mode === 'none') {
    warnings.push(
      'sin router de trafico configurado: canary best-effort por replica (documentado, D4); los pesos reales requieren ALB o Gateway API'
    );
    return {
      ...base,
      verdict: 'N/A',
      status: 'N/A',
      bestEffort: {
        byReplica: true,
        documented: true,
        note: 'ver docs/ci-cd/stage10-traffic-router.md §3',
      },
      alb: null,
      gateway: null,
    };
  }

  if (mode === 'alb') {
    const alb = validateAlbController(albStatus);
    errors.push(...alb.errors);
    const verdict = errors.length === 0 ? 'PASS' : 'FAIL';
    if (verdict === 'PASS') {
      warnings.push(
        `ALB listo: AWS LB Controller ${alb.controllerVersion}, IP mode, region ${alb.awsRegion}, target group healthy`
      );
    }
    return {
      ...base,
      verdict,
      status: verdict,
      alb: {
        ready: alb.ok,
        controllerVersion: alb.controllerVersion,
        awsRegion: alb.awsRegion,
        checks: alb.checks,
        targetGroup: alb.targetGroup,
      },
      gateway: null,
      bestEffort: null,
    };
  }

  // gateway-api
  const decisionSelectsGateway =
    adr.closed === true && adr.selected === 'gateway-api';
  if (!decisionSelectsGateway) {
    warnings.push(
      adr.closed
        ? `Gateway API es advisory: la decision cerrada (ADR, selected=${adr.selected}) no lo selecciona (D2)`
        : 'Gateway API es advisory: decision ALB vs Gateway API pendiente (spike/ADR, D2)'
    );
    return {
      ...base,
      verdict: 'ADVISORY',
      status: 'ADVISORY',
      advisory: true,
      gateway: {
        ready: toBool(gatewayReady, false),
        blocking: false,
        decisionClosed: adr.closed,
        selected: adr.selected,
      },
      alb: null,
      bestEffort: null,
    };
  }
  const ready = toBool(gatewayReady, false);
  if (!ready) {
    errors.push(
      'Gateway API seleccionado por ADR pero gatewayReady != true (fail-closed)'
    );
  }
  const verdict = errors.length === 0 ? 'PASS' : 'FAIL';
  return {
    ...base,
    verdict,
    status: verdict,
    gateway: {
      ready,
      blocking: true,
      decisionClosed: true,
      selected: adr.selected,
    },
    alb: null,
    bestEffort: null,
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

function readTextFile(filePath) {
  if (!filePath) return { text: '', error: null, exists: false };
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    return { text: '', error: null, exists: false };
  }
  try {
    return {
      text: fs.readFileSync(resolved, 'utf8'),
      error: null,
      exists: true,
    };
  } catch (error) {
    return {
      text: '',
      error: `no se pudo leer ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
      exists: false,
    };
  }
}

function parseAlbStatus(value) {
  if (value === undefined || value === null) {
    return { status: null, error: null };
  }
  if (typeof value === 'object') return { status: value, error: null };
  const raw = String(value).trim();
  if (!raw) return { status: null, error: null };
  if (raw.startsWith('{')) {
    try {
      return { status: JSON.parse(raw), error: null };
    } catch (error) {
      return {
        status: null,
        error: `alb-status JSON invalido: ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  }
  const resolved = path.resolve(raw);
  if (!fs.existsSync(resolved)) {
    return { status: null, error: `alb-status archivo ausente: ${raw}` };
  }
  try {
    return {
      status: JSON.parse(fs.readFileSync(resolved, 'utf8')),
      error: null,
    };
  } catch (error) {
    return {
      status: null,
      error: `alb-status invalido (${raw}): ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

function runCli(argv) {
  const args = parseArgs(argv);
  const outPath = path.resolve(
    args.out || 'stage10-reports/traffic-router.json'
  );
  const router = args.router ?? process.env.STAGE10_TRAFFIC_ROUTER ?? 'auto';
  const albInput = args['alb-status'] ?? process.env.STAGE10_ALB_STATUS ?? '';
  const parsedAlb = parseAlbStatus(albInput);
  const adrPath = args.adr || DEFAULT_ADR_PATH;
  const adrRead = readTextFile(adrPath);
  const report = evaluateGate({
    router,
    albStatus: parsedAlb.status,
    adrText: adrRead.text,
    gatewayReady:
      args['gateway-ready'] ?? process.env.STAGE10_GATEWAY_API_READY ?? 'false',
    now: args.now || new Date(),
  });
  if (parsedAlb.error) {
    report.errors = [parsedAlb.error, ...report.errors];
    report.verdict = 'FAIL';
    report.status = 'FAIL';
  }
  if (adrRead.error) {
    report.errors = [adrRead.error, ...report.errors];
    report.verdict = 'FAIL';
    report.status = 'FAIL';
  }
  if (
    normalizeText(router).toLowerCase() === 'alb' &&
    !parsedAlb.status &&
    !parsedAlb.error
  ) {
    // alb-status ausente: validateAlbController ya reporta fail-closed.
  }
  try {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  } catch (error) {
    console.error(
      `❌ Stage 10 traffic router: no se pudo escribir el reporte: ${error instanceof Error ? error.message : String(error)}`
    );
    return 2;
  }
  for (const warning of report.warnings) {
    console.log(`::warning title=Stage 10 traffic router::${warning}`);
  }
  if (report.verdict === 'FAIL') {
    console.error('❌ Stage 10 traffic router FAIL:');
    for (const error of report.errors) console.error(`   ${error}`);
    console.error(`   report=${outPath}`);
    return 1;
  }
  console.log(
    `✅ Stage 10 traffic router ${report.verdict}: router=${report.router.mode} (ADR selected=${report.adr.selected ?? 'none'}, closed=${report.adr.closed}) → ${outPath}`
  );
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
