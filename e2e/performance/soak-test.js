import http from 'k6/http';
import { check } from 'k6';

/**
 * Soak test de Stage 8 (change `ci-stage8-soak-schedule`): carga promedio
 * sostenida durante <= 6 h por job (típico 2–8 h; se falla si se pide > 6 h).
 * Umbrales base de p95/error; el gate de memoria (working set) y las derivas
 * p95/error se evalúan post-run en `scripts/ci/soak-verdict.mjs`.
 */
const baseUrl = __ENV.STAGING_URL;
const soakPath =
  __ENV.SOAK_PATH || __ENV.AUTOSCALING_LOAD_PATH || __ENV.LOAD_PATH;

if (!baseUrl) throw new Error('STAGING_URL es obligatorio');
if (!soakPath) throw new Error('SOAK_PATH es obligatorio');

export const SOAK_MAX_DURATION_SECONDS = 6 * 60 * 60;

const rawDuration = Number(__ENV.SOAK_DURATION_SECONDS || 7200);
if (!Number.isFinite(rawDuration) || rawDuration <= 0) {
  throw new Error('SOAK_DURATION_SECONDS inválido');
}
if (rawDuration > SOAK_MAX_DURATION_SECONDS) {
  throw new Error(
    'SOAK_DURATION_SECONDS excede 6h (21600s): dividir o fallar (fail-closed)'
  );
}
const durationSeconds = Math.max(60, Math.round(rawDuration));
const rate = Number(__ENV.SOAK_RATE || 10);
const p95Ms = Number(__ENV.SOAK_P95_MS || 500);
const errorRate = Number(__ENV.SOAK_ERROR_RATE || 0.05);
const preAllocatedVUs = Number(__ENV.SOAK_VUS || 20);
const maxVUs = Number(__ENV.SOAK_MAX_VUS || 50);

const registry = {
  digest: __ENV.RUN_DIGEST || 'unknown',
  commit: __ENV.RUN_COMMIT || 'unknown',
  runner: __ENV.RUN_RUNNER || 'unknown',
  date: __ENV.RUN_DATE || new Date().toISOString(),
  versionLine: __ENV.RUN_VERSION_LINE || 'unknown',
};

export const options = {
  tags: { ...registry },
  scenarios: {
    soak: {
      executor: 'constant-arrival-rate',
      rate,
      timeUnit: '1s',
      duration: `${durationSeconds}s`,
      preAllocatedVUs,
      maxVUs,
    },
  },
  thresholds: {
    http_req_duration: [{ threshold: `p(95)<${p95Ms}`, abortOnFail: false }],
    http_req_failed: [{ threshold: `rate<${errorRate}`, abortOnFail: false }],
    dropped_iterations: [{ threshold: 'count==0', abortOnFail: false }],
  },
};

export default function () {
  const res = http.get(`${baseUrl}${soakPath}`);
  check(res, {
    'status < 500': (r) => r.status < 500,
  });
}

export function handleSummary(data) {
  const m = data.metrics ?? {};
  const summary = {
    version: 1,
    kind: 'stage8-soak-summary',
    generatedAt: new Date().toISOString(),
    scenario: {
      rate,
      durationSeconds,
      preAllocatedVUs,
      maxVUs,
    },
    registry,
    rateLimit: null,
    thresholds: data.thresholds ?? {},
    metrics: m,
    state: data.state ?? {},
  };
  const outPath = __ENV.SOAK_SUMMARY_PATH || 'soak-summary.json';
  const text = [
    `Soak: rate=${rate}/s duration=${durationSeconds}s versionLine=${registry.versionLine}`,
    `p95=${m.http_req_duration?.values?.['p(95)'] ?? 'n/a'} ms`,
    `http_req_failed=${m.http_req_failed?.values?.rate ?? 'n/a'}`,
    `dropped_iterations=${m.dropped_iterations?.values?.count ?? 0}`,
  ].join('\n');
  return {
    [outPath]: JSON.stringify(summary, null, 2),
    stdout: `${text}\n`,
  };
}
