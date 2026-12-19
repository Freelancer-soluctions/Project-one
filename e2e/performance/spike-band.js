/**
 * Plan y lectura de fases del spike test de Stage 8 (change
 * `ci-stage8-spike-test-gate`). Módulo puro (sin imports de k6) para poder
 * testearlo con vitest, igual que `rate-limit-load.js`.
 *
 * Fases: `base` (línea base) -> `burst` (ráfaga corta) -> `recovery`
 * (ventana de recuperación). Duración total por defecto ~7 min:
 * 120 s + 60 s + 240 s = 420 s.
 * Criterio: p95 y error rate de `recovery` vuelven a la banda de `base`
 * ±`bandPct`% (heurística k6, calibrable). La comparación es post-run
 * (`scripts/ci/spike-verdict.mjs`): los thresholds de k6 son estáticos y no
 * pueden comparar fases.
 */
export const SPIKE_PHASES = ['base', 'burst', 'recovery'];
export const SPIKE_DEFAULT_BASE_SECONDS = 120;
export const SPIKE_DEFAULT_BURST_SECONDS = 60;
export const SPIKE_DEFAULT_RECOVERY_SECONDS = 240;
export const SPIKE_DEFAULT_TOTAL_SECONDS = 420;
export const SPIKE_MAX_DURATION_SECONDS = 900;
export const SPIKE_DEFAULT_BASE_RATE = 10;
export const SPIKE_DEFAULT_BURST_RATE = 50;
export const SPIKE_DEFAULT_BAND_PCT = 10;
export const SPIKE_DEFAULT_P95_MS = 500;
export const SPIKE_DEFAULT_ERROR_RATE = 0.05;
export const SPIKE_DEFAULT_VUS = 20;
export const SPIKE_DEFAULT_MAX_VUS = 150;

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
 * Resuelve el plan del spike desde las variables de entorno de k6.
 * Fail-closed: valores no positivos, ráfaga <= base o total > 900 s fallan.
 *
 * @param {Record<string, string|undefined>} [env]
 */
export function resolveSpikePlan(env = {}) {
  const baseSeconds = positiveInt(
    env.SPIKE_BASE_SECONDS,
    SPIKE_DEFAULT_BASE_SECONDS,
    'SPIKE_BASE_SECONDS'
  );
  const burstSeconds = positiveInt(
    env.SPIKE_BURST_SECONDS,
    SPIKE_DEFAULT_BURST_SECONDS,
    'SPIKE_BURST_SECONDS'
  );
  const recoverySeconds = positiveInt(
    env.SPIKE_RECOVERY_SECONDS,
    SPIKE_DEFAULT_RECOVERY_SECONDS,
    'SPIKE_RECOVERY_SECONDS'
  );
  const totalSeconds = baseSeconds + burstSeconds + recoverySeconds;
  if (totalSeconds > SPIKE_MAX_DURATION_SECONDS) {
    throw new Error(
      `duración total del spike ${totalSeconds}s excede ${SPIKE_MAX_DURATION_SECONDS}s (máx 15 min): acortar fases`
    );
  }
  const baseRate = positiveNumber(
    env.SPIKE_BASE_RATE,
    SPIKE_DEFAULT_BASE_RATE,
    'SPIKE_BASE_RATE'
  );
  const burstRate = positiveNumber(
    env.SPIKE_BURST_RATE,
    SPIKE_DEFAULT_BURST_RATE,
    'SPIKE_BURST_RATE'
  );
  if (burstRate <= baseRate) {
    throw new Error('SPIKE_BURST_RATE debe ser > SPIKE_BASE_RATE (ráfaga)');
  }
  const bandPct = positiveNumber(
    env.SPIKE_BAND_PCT,
    SPIKE_DEFAULT_BAND_PCT,
    'SPIKE_BAND_PCT'
  );
  const p95Ms = positiveNumber(
    env.SPIKE_P95_MS,
    SPIKE_DEFAULT_P95_MS,
    'SPIKE_P95_MS'
  );
  const errorRate = positiveNumber(
    env.SPIKE_ERROR_RATE,
    SPIKE_DEFAULT_ERROR_RATE,
    'SPIKE_ERROR_RATE'
  );
  const preAllocatedVUs = positiveInt(
    env.SPIKE_VUS,
    SPIKE_DEFAULT_VUS,
    'SPIKE_VUS'
  );
  const maxVUs = positiveInt(
    env.SPIKE_MAX_VUS,
    SPIKE_DEFAULT_MAX_VUS,
    'SPIKE_MAX_VUS'
  );
  if (maxVUs < preAllocatedVUs) {
    throw new Error('SPIKE_MAX_VUS debe ser >= SPIKE_VUS');
  }
  return {
    baseSeconds,
    burstSeconds,
    recoverySeconds,
    totalSeconds,
    baseRate,
    burstRate,
    bandPct,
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
 * Devuelve `null` en los campos ausentes (el veredicto es fail-closed).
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
