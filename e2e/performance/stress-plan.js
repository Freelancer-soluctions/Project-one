/**
 * Plan del stress test de Stage 8 (change `ci-stage8-stress-breakpoint`).
 * Módulo puro (sin imports de k6) para poder testearlo con vitest.
 *
 * Stress informativo + supervivencia (advisory por diseño): carga > promedio
 * durante 5–60 min. Fases: `base` (línea base a carga promedio) -> `stress`
 * (carga > promedio, duración 300–3600 s) -> `recovery` (vuelta a carga
 * promedio). El criterio "sobrevive y se recupera" se registra como evidencia
 * informativa en `scripts/ci/stress-verdict.mjs` (sin gate).
 */
export const STRESS_PHASES = ['base', 'stress', 'recovery'];
export const STRESS_MIN_DURATION_SECONDS = 5 * 60;
export const STRESS_MAX_DURATION_SECONDS = 60 * 60;
export const STRESS_DEFAULT_DURATION_SECONDS = 600;
export const STRESS_DEFAULT_BASE_SECONDS = 60;
export const STRESS_DEFAULT_RECOVERY_SECONDS = 60;
export const STRESS_DEFAULT_AVERAGE_RATE = 20;
export const STRESS_DEFAULT_RATE = 40;
export const STRESS_DEFAULT_P95_MS = 1000;
export const STRESS_DEFAULT_ERROR_RATE = 0.1;
export const STRESS_DEFAULT_VUS = 40;
export const STRESS_DEFAULT_MAX_VUS = 200;

function positiveInt(raw, fallback, name) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} inválido`);
  }
  return Math.round(value);
}

function positiveNumber(raw, fallback, name) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} inválido`);
  }
  return value;
}

/**
 * Resuelve el plan del stress desde las variables de entorno de k6.
 * Fail-closed: duración fuera de 5–60 min, carga <= promedio, valores no
 * positivos o `maxVUs < preAllocatedVUs` lanzan error.
 *
 * @param {Record<string, string|undefined>} [env]
 */
export function resolveStressPlan(env = {}) {
  const durationSeconds = positiveInt(
    env.STRESS_DURATION_SECONDS,
    STRESS_DEFAULT_DURATION_SECONDS,
    'STRESS_DURATION_SECONDS'
  );
  if (
    durationSeconds < STRESS_MIN_DURATION_SECONDS ||
    durationSeconds > STRESS_MAX_DURATION_SECONDS
  ) {
    throw new Error(
      `STRESS_DURATION_SECONDS=${durationSeconds}: el stress debe durar entre 5 y 60 min (300-3600 s)`
    );
  }
  const averageRate = positiveNumber(
    env.STRESS_AVERAGE_RATE,
    STRESS_DEFAULT_AVERAGE_RATE,
    'STRESS_AVERAGE_RATE'
  );
  const stressRate = positiveNumber(
    env.STRESS_RATE,
    STRESS_DEFAULT_RATE,
    'STRESS_RATE'
  );
  if (stressRate <= averageRate) {
    throw new Error(
      'STRESS_RATE debe ser > STRESS_AVERAGE_RATE (carga > promedio)'
    );
  }
  const baseSeconds = positiveInt(
    env.STRESS_BASE_SECONDS,
    STRESS_DEFAULT_BASE_SECONDS,
    'STRESS_BASE_SECONDS'
  );
  const recoverySeconds = positiveInt(
    env.STRESS_RECOVERY_SECONDS,
    STRESS_DEFAULT_RECOVERY_SECONDS,
    'STRESS_RECOVERY_SECONDS'
  );
  const p95Ms = positiveNumber(
    env.STRESS_P95_MS,
    STRESS_DEFAULT_P95_MS,
    'STRESS_P95_MS'
  );
  const errorRate = positiveNumber(
    env.STRESS_ERROR_RATE,
    STRESS_DEFAULT_ERROR_RATE,
    'STRESS_ERROR_RATE'
  );
  const preAllocatedVUs = positiveInt(
    env.STRESS_VUS,
    STRESS_DEFAULT_VUS,
    'STRESS_VUS'
  );
  const maxVUs = positiveInt(
    env.STRESS_MAX_VUS,
    STRESS_DEFAULT_MAX_VUS,
    'STRESS_MAX_VUS'
  );
  if (maxVUs < preAllocatedVUs) {
    throw new Error('STRESS_MAX_VUS debe ser >= STRESS_VUS');
  }
  return {
    durationSeconds,
    averageRate,
    stressRate,
    baseSeconds,
    recoverySeconds,
    totalSeconds: baseSeconds + durationSeconds + recoverySeconds,
    p95Ms,
    errorRate,
    preAllocatedVUs,
    maxVUs,
  };
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Extrae p95, error rate y nº de requests de una fase a partir de los
 * submetrics etiquetados por `phase` en `data.metrics` de k6.
 *
 * @param {Record<string, any>} metrics
 * @param {string} phase
 */
export function extractPhase(metrics, phase) {
  const m = metrics ?? {};
  const duration = m[`http_req_duration{phase:${phase}}`]?.values ?? {};
  const failed = m[`http_req_failed{phase:${phase}}`]?.values ?? {};
  const requestsMetric = m[`http_reqs{phase:${phase}}`]?.values ?? {};
  const requests =
    finiteNumber(duration.count) ?? finiteNumber(requestsMetric.count) ?? null;
  return {
    p95Ms: finiteNumber(duration['p(95)']),
    errorRate: finiteNumber(failed.rate),
    requests,
  };
}
