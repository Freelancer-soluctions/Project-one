#!/usr/bin/env node

// ============================================================================
// deployment-smoke.mjs — Deployment Smoke Test de Stage 6 (una sola pasada)
// (change `cd-stage6-deployment-smoke`)
// ============================================================================
// Verifica el deploy EXTERNO (dominio + TLS + WAF), NO los journeys de usuario:
// los journeys son la Smoke Suite de Stage 7 (`npm run test:smoke`), que corre
// aparte en `deploy.yml`. Aquí solo se comprueba que el deploy aterrizó y sirve:
//
//   a) `GET /health`  -> 200 (liveness + DB)
//   b) `GET /ready`   -> 200 (migraciones aplicadas)
//   c) digest         -> el digest desplegado == EXPECTED_DIGEST (fail-closed)
//   d) `migrate status` en task one-off de ECS -> exit 0
//   e) TLS            -> certificado válido y >= 7 días restantes
//   f) read           -> un GET público (`/version`) responde 200
//   g) canary         -> opcional por env (`CANARY_ENABLED=true`), default OFF
//
// Salida: reporte JSON en stdout + exit 0 (pass) / 1 (fail). Cada check recibe
// dependencias inyectables para testear sin red ni AWS
// (`deployment-smoke.test.mjs`).
// ============================================================================

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { verifyPushedDigest } from './deploy-digest-verify.mjs';

export const TLS_MIN_DAYS = 7;
export const DEFAULT_TIMEOUT_MS = 10_000;

/**
 * GET con timeout; nunca lanza (devuelve `ok:false`).
 *
 * @param {{ fetchImpl: typeof fetch, url: string, timeoutMs?: number }} input
 * @returns {Promise<{ ok: boolean, status: number, body: string, error?: string }>}
 */
export async function httpGet({
  fetchImpl,
  url,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      signal: controller.signal,
      redirect: 'follow',
    });
    const body = await response.text();
    return { ok: response.status === 200, status: response.status, body };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      body: '',
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timer);
  }
}

/** `true` si el código HTTP es exactamente 200. */
export function checkStatus({ name, status }) {
  return {
    name,
    ok: status === 200,
    detail: `${name} -> ${status}`,
  };
}

/**
 * Certificado TLS: parsea la salida de `openssl x509 -enddate` y exige
 * `>= minDays` de validez. Cualquier error de TLS es fallo.
 *
 * @param {{ name: string, endDate: string, now: Date, minDays?: number }} input
 */
export function checkCertificate({
  name,
  endDate,
  now,
  minDays = TLS_MIN_DAYS,
}) {
  const expiresAt = new Date(endDate);
  if (Number.isNaN(expiresAt.getTime())) {
    return {
      name: 'tls',
      ok: false,
      detail: `fecha de cert inválida: ${endDate}`,
    };
  }
  const remainingDays = (expiresAt.getTime() - now.getTime()) / 86_400_000;
  return {
    name: 'tls',
    ok: remainingDays >= minDays,
    detail: `${name} expira en ${remainingDays.toFixed(1)} días (mínimo ${minDays})`,
  };
}

/**
 * Digest desplegado vs el verificado por GOVERNANCE (fail-closed). Reusa la
 * lógica de `deploy-digest-verify.mjs` (platformDigest, nunca indexDigest).
 */
export function checkDigest({ expectedDigest, deployedDigest }) {
  const { ok, errors } = verifyPushedDigest({
    expectedDigest,
    pushedDigest: deployedDigest,
  });
  return {
    name: 'digest',
    ok,
    detail: ok ? `digest ${deployedDigest}` : errors.join('; '),
  };
}

/** `migrate status` one-off: exit code 0 => migraciones al día. */
export function checkMigrateStatus({ exitCode }) {
  return {
    name: 'migrate-status',
    ok: exitCode === 0,
    detail: `migrate status exit=${exitCode}`,
  };
}

/**
 * Canary opcional (default OFF). `requests`/`errors` son la muestra de la
 * ventana; sin muestra no se puede fallar ni aprobar -> skip explícito.
 */
export function checkCanary({
  enabled,
  requests = 0,
  errors = 0,
  threshold = 0.01,
}) {
  if (!enabled) {
    return {
      name: 'canary',
      ok: true,
      skipped: true,
      detail: 'CANARY_ENABLED!=true (off)',
    };
  }
  if (!(requests > 0)) {
    return {
      name: 'canary',
      ok: false,
      detail: 'canary sin requests en la ventana',
    };
  }
  const errorRate = errors / requests;
  return {
    name: 'canary',
    ok: errorRate <= threshold,
    detail: `error-rate ${(errorRate * 100).toFixed(2)}% (máx ${(threshold * 100).toFixed(2)}%)`,
  };
}

/**
 * Ejecuta el smoke completo. `checks` recibe las promesas ya resueltas por el
 * caller (CLI) o por el test.
 *
 * @param {{ checks: Array<{name: string, ok: boolean, skipped?: boolean, detail?: string}> }} input
 */
export function evaluateDeploymentSmoke({ checks }) {
  const failed = checks.filter((check) => !check.ok);
  return {
    passed: failed.length === 0,
    checks,
    failed: failed.map((check) => `${check.name}: ${check.detail ?? 'falló'}`),
  };
}

/** Lee la fecha de expiración de un cert con `openssl s_client` + `openssl x509`. */
export function certificateEndDate({ hostname, runCommand }) {
  // `-verify_return_error` + `-verify_hostname`: además de la fecha se valida
  // la cadena y el nombre; un cert que no verifica aborta (fail-closed).
  const pem = runCommand(
    'openssl',
    [
      's_client',
      '-connect',
      `${hostname}:443`,
      '-servername',
      hostname,
      '-verify_return_error',
      '-verify_hostname',
      hostname,
    ],
    { input: '' }
  );
  return runCommand('openssl', ['x509', '-noout', '-enddate'], {
    input: pem,
  });
}

/** Corre `migrate status` en una task one-off de ECS y espera el stop. */
export function runMigrateStatusTask({
  runCommand,
  cluster,
  taskDefinition,
  subnets,
  securityGroups,
  // Igual que la migración de C3: se respeta el valor del servicio (la task
  // hereda su red). Forzar DISABLED rompería una task en subredes públicas
  // (sin IP pública no alcanza ECR ni Secrets Manager).
  assignPublicIp = 'DISABLED',
  containerName = 'api',
  timeoutMs = 180_000,
}) {
  const network = JSON.stringify({
    awsvpcConfiguration: {
      subnets,
      securityGroups,
      assignPublicIp,
    },
  });
  const overrides = JSON.stringify({
    containerOverrides: [
      {
        name: containerName,
        command: ['npx', '--no-install', 'prisma', 'migrate', 'status'],
      },
    ],
  });

  const taskArn = runCommand('aws', [
    'ecs',
    'run-task',
    '--cluster',
    cluster,
    '--task-definition',
    taskDefinition,
    '--count',
    '1',
    '--launch-type',
    'FARGATE',
    '--network-configuration',
    network,
    '--overrides',
    overrides,
    '--query',
    'tasks[0].taskArn',
    '--output',
    'text',
    '--no-cli-pager',
  ]).trim();

  if (!taskArn.startsWith('arn:')) {
    throw new Error(`run-task no devolvió un task ARN: "${taskArn}"`);
  }

  runCommand('aws', [
    'ecs',
    'wait',
    'tasks-stopped',
    '--cluster',
    cluster,
    '--tasks',
    taskArn,
    '--cli-read-timeout',
    String(Math.ceil(timeoutMs / 1000)),
    '--no-cli-pager',
  ]);

  const exitCodes = JSON.parse(
    runCommand('aws', [
      'ecs',
      'describe-tasks',
      '--cluster',
      cluster,
      '--tasks',
      taskArn,
      '--query',
      'tasks[0].containers[*].exitCode',
      '--output',
      'json',
      '--no-cli-pager',
    ])
  );

  const exitCode = Array.isArray(exitCodes)
    ? exitCodes.find((code) => code !== null)
    : undefined;
  if (exitCode === undefined) {
    throw new Error('migrate status one-off sin exitCode (task no arrancó)');
  }
  return { exitCode };
}

/** CLI: corre los checks reales contra `BASE_URL` (externo: dominio+TLS+WAF). */
async function main() {
  const baseUrl = process.env.BASE_URL;
  if (!baseUrl) {
    console.error('::error::BASE_URL es obligatorio (URL externa del entorno)');
    process.exit(1);
  }

  const checks = [];
  const fetchImpl = fetch;

  const health = await httpGet({ fetchImpl, url: `${baseUrl}/health` });
  checks.push(checkStatus({ name: 'health', status: health.status }));

  const ready = await httpGet({ fetchImpl, url: `${baseUrl}/ready` });
  checks.push(checkStatus({ name: 'ready', status: ready.status }));

  if (process.env.EXPECTED_DIGEST) {
    checks.push(
      checkDigest({
        expectedDigest: process.env.EXPECTED_DIGEST,
        // Digest real de la revisión registrada (`image` ...@sha256:...).
        deployedDigest: process.env.DEPLOYED_DIGEST,
      })
    );
  } else {
    checks.push({
      name: 'digest',
      ok: false,
      detail: 'EXPECTED_DIGEST no definido',
    });
  }

  const read = await httpGet({ fetchImpl, url: `${baseUrl}/version` });
  checks.push(
    read.ok
      ? checkStatus({ name: 'read', status: read.status })
      : {
          name: 'read',
          ok: false,
          detail: `read /version -> ${read.status}${read.error ? ` (${read.error})` : ''}`,
        }
  );

  // TLS (fail-closed): la fecha de expiración sale del cert presentado con SNI.
  try {
    const hostname = new URL(baseUrl).hostname;
    const endDateOutput = certificateEndDate({
      hostname,
      runCommand: (cmd, args, options) =>
        execFileSync(cmd, args, { encoding: 'utf8', ...options }),
    });
    const endDate = String(endDateOutput)
      .trim()
      .replace(/^notAfter=/, '');
    checks.push(checkCertificate({ name: hostname, endDate, now: new Date() }));
  } catch (error) {
    checks.push({
      name: 'tls',
      ok: false,
      detail: `TLS error: ${error instanceof Error ? error.message : String(error)}`,
    });
  }

  // `prisma migrate status` en una task one-off de ECS (misma red del servicio).
  try {
    const network = JSON.parse(process.env.NETWORK_JSON ?? '{}');
    const { subnets, securityGroups, assignPublicIp } =
      network.awsvpcConfiguration ?? {};
    if (!process.env.TASK_DEF_ARN || !process.env.CLUSTER || !subnets?.length) {
      throw new Error('faltan TASK_DEF_ARN/CLUSTER/NETWORK_JSON');
    }
    const { exitCode } = runMigrateStatusTask({
      runCommand: (cmd, args) =>
        execFileSync(cmd, args, {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        }),
      cluster: process.env.CLUSTER,
      taskDefinition: process.env.TASK_DEF_ARN,
      subnets,
      securityGroups: securityGroups ?? [],
      assignPublicIp: assignPublicIp ?? 'DISABLED',
    });
    checks.push(checkMigrateStatus({ exitCode }));
  } catch (error) {
    checks.push({
      name: 'migrate-status',
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    });
  }

  checks.push(
    checkCanary({
      enabled: process.env.CANARY_ENABLED === 'true',
      requests: Number(process.env.CANARY_REQUESTS ?? 0),
      errors: Number(process.env.CANARY_ERRORS ?? 0),
      threshold: Number(process.env.CANARY_ERROR_THRESHOLD ?? 0.01),
    })
  );

  const report = evaluateDeploymentSmoke({ checks });
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.passed ? 0 : 1);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    console.error(`::error::deployment smoke failed: ${error.message}`);
    process.exit(1);
  });
}
