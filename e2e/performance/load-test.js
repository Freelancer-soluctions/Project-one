import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';
import {
  buildExemptionHeader,
  classifyStatus,
  identityHeaders,
  parseIdentities,
  resolveRateLimitPlan,
} from './rate-limit-load.js';

/**
 * Load test gate de Stage 8 (change `ci-stage8-load-test-gate`) +
 * rate-limit bajo carga legítima (change `ci-stage8-security-rate-limit-load`).
 *
 * - Executor: constant-arrival-rate (modelo abierto), duración 5–60 min
 *   (`LOAD_DURATION_SECONDS`, default 300; se acota a [300, 3600]).
 * - Thresholds: p95 (`LOAD_P95_MS`), error rate (`LOAD_ERROR_RATE`) y
 *   `dropped_iterations` (si no se sostuvo la tasa, la corrida es INVÁLIDA).
 * - 429: Counter propio (`http_429`), no cuenta en `http_req_failed`
 *   (`expectedStatuses` incluye 429). Threshold `count==0`.
 * - Rate-limit bajo carga (`RATE_LIMIT_LOAD_ACTIVE=true`; si no, N/A):
 *   contadores propios `rate_limit_expected_429`, `rate_limit_unexpected_429`
 *   y `rate_limit_unexpected_503` por identidad de prueba; varias identidades
 *   (cabecera/cookie) para API; una sola IP y tasa < límite para login/OTP.
 *   Exención solo por cabecera secreta en STAGING.
 * - Seguridad: `abortOnFail` + `delayAbortEval: '30s'` en error rate.
 * - Salida: `summary.json` en `PERF_SUMMARY_PATH` (default `summary.json`),
 *   con `rateLimit` (expected/unexpected) para Stage 9. El exit code de k6 (99)
 *   es diagnóstico; el veredicto lo hace `scripts/ci/load-gate-verdict.mjs`.
 */
const baseUrl = __ENV.STAGING_URL;
const loadPath = __ENV.AUTOSCALING_LOAD_PATH || __ENV.LOAD_PATH;

if (!baseUrl) throw new Error('STAGING_URL es obligatorio');
if (!loadPath) throw new Error('LOAD_PATH es obligatorio');

const rawRate = Number(__ENV.LOAD_RATE || 20);
const rawDuration = Number(__ENV.LOAD_DURATION_SECONDS || 300);
const durationSeconds = Math.min(3600, Math.max(300, rawDuration));
const p95Ms = Number(__ENV.LOAD_P95_MS || 500);
const errorRate = Number(__ENV.LOAD_ERROR_RATE || 0.05);
const preAllocatedVUs = Number(__ENV.LOAD_VUS || 30);
const maxVUs = Number(__ENV.LOAD_MAX_VUS || 100);

// Rate-limit bajo carga legítima (condicional: N/A si staging no lo tiene).
const rateLimitActive =
  String(__ENV.RATE_LIMIT_LOAD_ACTIVE || 'false') === 'true';
const identities = rateLimitActive
  ? parseIdentities(__ENV.RATE_LIMIT_IDENTITIES || '[]')
  : [];
const plan = resolveRateLimitPlan({
  active: rateLimitActive,
  rate: rawRate,
  identities,
  identityLimit: Number(__ENV.RATE_LIMIT_IDENTITY_LIMIT || 100),
  anonLimit: Number(__ENV.RATE_LIMIT_ANON_LIMIT || 20),
  windowSeconds: Number(__ENV.RATE_LIMIT_WINDOW_SECONDS || 60),
});
const rate = plan.rate;
const rateLimitPath =
  plan.mode === 'anonymous-single-ip'
    ? __ENV.RATE_LIMIT_ANON_PATH || loadPath
    : loadPath;
const exemptionHeaders = rateLimitActive
  ? buildExemptionHeader({
      headerName: __ENV.RATE_LIMIT_EXEMPTION_HEADER || '',
      secret: __ENV.RATE_LIMIT_EXEMPTION_SECRET || '',
      environment: __ENV.RUN_ENV || '',
    })
  : {};

// 429 se excluye de http_req_failed: lo mide el Counter propio `http_429`.
http.setResponseCallback(http.expectedStatuses({ min: 200, max: 399 }, 429));

const http429 = new Counter('http_429');
const expected429 = new Counter('rate_limit_expected_429');
const unexpected429 = new Counter('rate_limit_unexpected_429');
const unexpected503 = new Counter('rate_limit_unexpected_503');

const registry = {
  digest: __ENV.RUN_DIGEST || 'unknown',
  commit: __ENV.RUN_COMMIT || 'unknown',
  runner: __ENV.RUN_RUNNER || 'unknown',
  date: __ENV.RUN_DATE || new Date().toISOString(),
};

const loadThresholds = {
  http_req_duration: [{ threshold: `p(95)<${p95Ms}`, abortOnFail: false }],
  http_req_failed: [
    {
      threshold: `rate<${errorRate}`,
      abortOnFail: true,
      delayAbortEval: '30s',
    },
  ],
  dropped_iterations: [{ threshold: 'count==0', abortOnFail: false }],
  http_429: [{ threshold: 'count==0', abortOnFail: false }],
};
if (rateLimitActive) {
  // En modo activo el 429 esperado no falla: deciden los contadores propios.
  loadThresholds.http_429 = [{ threshold: 'count>=0', abortOnFail: false }];
  loadThresholds.rate_limit_unexpected_429 = [
    { threshold: 'count==0', abortOnFail: false },
  ];
  loadThresholds.rate_limit_unexpected_503 = [
    { threshold: 'count==0', abortOnFail: false },
  ];
}

export const options = {
  tags: { ...registry },
  scenarios: {
    load: {
      executor: 'constant-arrival-rate',
      rate,
      timeUnit: '1s',
      duration: `${durationSeconds}s`,
      preAllocatedVUs,
      maxVUs,
    },
  },
  thresholds: loadThresholds,
};

export default function () {
  const identity =
    identities.length > 0 ? identities[__ITER % identities.length] : null;
  const headers = identityHeaders(identity, exemptionHeaders);
  const res = http.get(`${baseUrl}${rateLimitPath}`, { headers });

  if (res.status === 429) {
    http429.add(1);
  }
  if (rateLimitActive) {
    const offeredPerWindow = identity
      ? plan.offeredPerIdentityPerWindow
      : plan.offeredPerWindow;
    const kind = classifyStatus({
      status: res.status,
      offeredPerWindow,
      limit: plan.limit,
    });
    const tags = { identity: identity ? identity.id : 'anonymous-single-ip' };
    if (kind === 'expected_429') expected429.add(1, tags);
    if (kind === 'unexpected_429') unexpected429.add(1, tags);
    if (kind === 'unexpected_503') unexpected503.add(1, tags);
  }
  check(res, {
    'status < 500 o 429': (r) => r.status < 500 || r.status === 429,
  });
}

function counterValue(metrics, name) {
  return metrics?.[name]?.values?.count ?? 0;
}

export function handleSummary(data) {
  const m = data.metrics ?? {};
  const summaryRateLimit = plan.active
    ? {
        active: true,
        status:
          counterValue(m, 'rate_limit_unexpected_429') > 0 ||
          counterValue(m, 'rate_limit_unexpected_503') > 0
            ? 'FAIL'
            : 'PASS',
        mode: plan.mode,
        identities: identities.map((identity) => identity.id),
        offeredRatePerSecond: plan.rate,
        requestedRate: rawRate,
        windowSeconds: plan.windowSeconds,
        limitPerWindow: plan.limit,
        offeredPerIdentityPerWindow: plan.offeredPerIdentityPerWindow,
        belowLimit: plan.belowLimit,
        expected429: counterValue(m, 'rate_limit_expected_429'),
        unexpected429: counterValue(m, 'rate_limit_unexpected_429'),
        unexpected503: counterValue(m, 'rate_limit_unexpected_503'),
        exemption:
          exemptionHeaders && Object.keys(exemptionHeaders).length
            ? 'header'
            : 'none',
      }
    : {
        active: false,
        status: 'N/A',
        reason: 'staging sin rate-limit activo',
        expected429: 0,
        unexpected429: 0,
        unexpected503: 0,
      };

  const summary = {
    version: 1,
    kind: 'stage8-load-summary',
    generatedAt: new Date().toISOString(),
    scenario: {
      rate,
      durationSeconds,
      preAllocatedVUs,
      maxVUs,
    },
    registry,
    rateLimit: summaryRateLimit,
    thresholds: data.metrics ? (data.thresholds ?? {}) : {},
    metrics: data.metrics ?? {},
    state: data.state ?? {},
  };
  const outPath = __ENV.PERF_SUMMARY_PATH || 'summary.json';
  const text = [
    `Load test: rate=${rate}/s duration=${durationSeconds}s`,
    `p95=${summary.metrics?.http_req_duration?.values?.['p(95)'] ?? 'n/a'} ms`,
    `http_req_failed=${summary.metrics?.http_req_failed?.values?.rate ?? 'n/a'}`,
    `dropped_iterations=${summary.metrics?.dropped_iterations?.values?.count ?? 0}`,
    `http_429=${summary.metrics?.http_429?.values?.count ?? 0}`,
    `rate_limit=${summaryRateLimit.status} expected429=${summaryRateLimit.expected429} unexpected429=${summaryRateLimit.unexpected429} unexpected503=${summaryRateLimit.unexpected503}`,
  ].join('\n');
  return {
    [outPath]: JSON.stringify(summary, null, 2),
    stdout: `${text}\n`,
  };
}
