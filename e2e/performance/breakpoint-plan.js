/**
 * Plan del test de capacidad (breakpoint) de Stage 8 (change
 * `ci-stage8-stress-breakpoint`). Módulo puro (sin imports de k6).
 *
 * Breakpoint = descubrimiento de capacidad por escalones: rampa de tasa desde
 * `BREAKPOINT_START_RATE` hasta `BREAKPOINT_MAX_RATE` en `BREAKPOINT_STEPS`
 * pasos de `BREAKPOINT_STEP_SECONDS`. Solo se ejecuta por `workflow_dispatch`,
 * sin gate (advisory: no hay pass/fail estable de capacidad).
 */
export const BREAKPOINT_DEFAULT_START_RATE = 10;
export const BREAKPOINT_DEFAULT_MAX_RATE = 200;
export const BREAKPOINT_DEFAULT_STEPS = 10;
export const BREAKPOINT_DEFAULT_STEP_SECONDS = 60;
export const BREAKPOINT_MAX_DURATION_SECONDS = 60 * 60;
export const BREAKPOINT_DEFAULT_P95_MS = 500;
export const BREAKPOINT_DEFAULT_ERROR_RATE = 0.05;
export const BREAKPOINT_DEFAULT_VUS = 30;
export const BREAKPOINT_DEFAULT_MAX_VUS = 400;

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
 * Resuelve el plan de breakpoint desde variables de entorno de k6.
 *
 * @param {Record<string, string|undefined>} [env]
 */
export function resolveBreakpointPlan(env = {}) {
  const startRate = positiveNumber(
    env.BREAKPOINT_START_RATE,
    BREAKPOINT_DEFAULT_START_RATE,
    'BREAKPOINT_START_RATE'
  );
  const maxRate = positiveNumber(
    env.BREAKPOINT_MAX_RATE,
    BREAKPOINT_DEFAULT_MAX_RATE,
    'BREAKPOINT_MAX_RATE'
  );
  if (maxRate <= startRate) {
    throw new Error('BREAKPOINT_MAX_RATE debe ser > BREAKPOINT_START_RATE');
  }
  const steps = positiveInt(
    env.BREAKPOINT_STEPS,
    BREAKPOINT_DEFAULT_STEPS,
    'BREAKPOINT_STEPS'
  );
  const stepSeconds = positiveInt(
    env.BREAKPOINT_STEP_SECONDS,
    BREAKPOINT_DEFAULT_STEP_SECONDS,
    'BREAKPOINT_STEP_SECONDS'
  );
  const totalSeconds = steps * stepSeconds;
  if (totalSeconds > BREAKPOINT_MAX_DURATION_SECONDS) {
    throw new Error(
      `duración total del breakpoint ${totalSeconds}s excede ${BREAKPOINT_MAX_DURATION_SECONDS}s (máx 60 min): reducir pasos o duración`
    );
  }
  const p95Ms = positiveNumber(
    env.BREAKPOINT_P95_MS,
    BREAKPOINT_DEFAULT_P95_MS,
    'BREAKPOINT_P95_MS'
  );
  const errorRate = positiveNumber(
    env.BREAKPOINT_ERROR_RATE,
    BREAKPOINT_DEFAULT_ERROR_RATE,
    'BREAKPOINT_ERROR_RATE'
  );
  const preAllocatedVUs = positiveInt(
    env.BREAKPOINT_VUS,
    BREAKPOINT_DEFAULT_VUS,
    'BREAKPOINT_VUS'
  );
  const maxVUs = positiveInt(
    env.BREAKPOINT_MAX_VUS,
    BREAKPOINT_DEFAULT_MAX_VUS,
    'BREAKPOINT_MAX_VUS'
  );
  if (maxVUs < preAllocatedVUs) {
    throw new Error('BREAKPOINT_MAX_VUS debe ser >= BREAKPOINT_VUS');
  }
  const stepRates = [];
  const stages = [];
  for (let i = 0; i < steps; i += 1) {
    const targetRate = Number(
      (startRate + ((maxRate - startRate) * (i + 1)) / steps).toFixed(3)
    );
    stepRates.push(targetRate);
    stages.push({ step: i, targetRate, durationSeconds: stepSeconds });
  }
  return {
    startRate,
    maxRate,
    steps,
    stepSeconds,
    totalSeconds,
    p95Ms,
    errorRate,
    preAllocatedVUs,
    maxVUs,
    stepRates,
    stages,
  };
}

function finiteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Extrae p95, error rate y nº de requests de un escalón a partir de los
 * submetrics etiquetados por `step` en `data.metrics` de k6.
 *
 * @param {Record<string, any>} metrics
 * @param {number|string} step
 */
export function extractStep(metrics, step) {
  const m = metrics ?? {};
  const duration = m[`http_req_duration{step:${step}}`]?.values ?? {};
  const failed = m[`http_req_failed{step:${step}}`]?.values ?? {};
  const requestsMetric = m[`http_reqs{step:${step}}`]?.values ?? {};
  const requests =
    finiteNumber(duration.count) ?? finiteNumber(requestsMetric.count) ?? null;
  return {
    p95Ms: finiteNumber(duration['p(95)']),
    errorRate: finiteNumber(failed.rate),
    requests,
  };
}
