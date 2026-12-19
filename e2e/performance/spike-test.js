import http from 'k6/http';
import { check } from 'k6';
import { exec } from 'k6/execution';
import { SPIKE_PHASES, extractPhase, resolveSpikePlan } from './spike-band.js';

/**
 * Spike test de Stage 8 (change `ci-stage8-spike-test-gate`): ~7 min
 * (base -> ráfaga corta -> recuperación). Escenarios etiquetados por fase
 * (`phase: base|burst|recovery`) vía `startTime`; la comparación contra la
 * banda base ±10% (heurística k6, calibrable con `SPIKE_BAND_PCT`) se calcula
 * post-run en `scripts/ci/spike-verdict.mjs` porque los thresholds de k6 son
 * expresiones estáticas y no comparan fases (design
 * `ci-stage8-performance-verdict` D2).
 *
 * - Thresholds k6 (diagnóstico, no abortan): p95/error globales y
 *   `dropped_iterations count==0` (si no se sostuvo la tasa, corrida INVÁLIDA).
 * - Submetrics por fase (`http_req_duration{phase:...}` y
 *   `http_req_failed{phase:...}`) declarados para que `handleSummary` los
 *   emita.
 * - Salida: `spike-summary.json` (`SPIKE_SUMMARY_PATH`) con `phases` y
 *   `bandPct`. El exit code de k6 (99) es diagnóstico: decide el veredicto
 *   `scripts/ci/spike-verdict.mjs`.
 */
const baseUrl = __ENV.STAGING_URL;
const spikePath =
  __ENV.SPIKE_PATH || __ENV.AUTOSCALING_LOAD_PATH || __ENV.LOAD_PATH;

if (!baseUrl) throw new Error('STAGING_URL es obligatorio');
if (!spikePath) throw new Error('SPIKE_PATH es obligatorio');

const plan = resolveSpikePlan(__ENV);

const registry = {
  digest: __ENV.RUN_DIGEST || 'unknown',
  commit: __ENV.RUN_COMMIT || 'unknown',
  runner: __ENV.RUN_RUNNER || 'unknown',
  date: __ENV.RUN_DATE || new Date().toISOString(),
  versionLine: __ENV.RUN_VERSION_LINE || 'unknown',
};

// Submetrics por fase: thresholds estáticos mínimo que fuerzan su emisión en
// el summary. La banda ±% base->recuperación es post-run (spike-verdict.mjs).
const phaseThresholds = {};
for (const phase of SPIKE_PHASES) {
  phaseThresholds[`http_req_duration{phase:${phase}}`] = [
    { threshold: 'p(95)>=0', abortOnFail: false },
  ];
  phaseThresholds[`http_req_failed{phase:${phase}}`] = [
    { threshold: 'rate>=0', abortOnFail: false },
  ];
}

export const options = {
  tags: { ...registry },
  scenarios: {
    base: {
      executor: 'constant-arrival-rate',
      rate: plan.baseRate,
      timeUnit: '1s',
      duration: `${plan.baseSeconds}s`,
      preAllocatedVUs: plan.preAllocatedVUs,
      maxVUs: plan.maxVUs,
      startTime: '0s',
    },
    burst: {
      executor: 'constant-arrival-rate',
      rate: plan.burstRate,
      timeUnit: '1s',
      duration: `${plan.burstSeconds}s`,
      preAllocatedVUs: plan.preAllocatedVUs,
      maxVUs: plan.maxVUs,
      startTime: `${plan.baseSeconds}s`,
    },
    recovery: {
      executor: 'constant-arrival-rate',
      rate: plan.baseRate,
      timeUnit: '1s',
      duration: `${plan.recoverySeconds}s`,
      preAllocatedVUs: plan.preAllocatedVUs,
      maxVUs: plan.maxVUs,
      startTime: `${plan.baseSeconds + plan.burstSeconds}s`,
    },
  },
  thresholds: {
    http_req_duration: [
      { threshold: `p(95)<${plan.p95Ms}`, abortOnFail: false },
    ],
    http_req_failed: [
      { threshold: `rate<${plan.errorRate}`, abortOnFail: false },
    ],
    dropped_iterations: [{ threshold: 'count==0', abortOnFail: false }],
    ...phaseThresholds,
  },
};

export default function () {
  const phase = exec.scenario.name;
  const res = http.get(`${baseUrl}${spikePath}`, { tags: { phase } });
  check(res, {
    [`status < 500 (${phase})`]: (r) => r.status < 500,
  });
}

export function handleSummary(data) {
  const m = data.metrics ?? {};
  const phases = {};
  for (const phase of SPIKE_PHASES) {
    phases[phase] = extractPhase(m, phase);
  }
  const summary = {
    version: 1,
    kind: 'stage8-spike-summary',
    generatedAt: new Date().toISOString(),
    scenario: {
      baseRate: plan.baseRate,
      burstRate: plan.burstRate,
      baseSeconds: plan.baseSeconds,
      burstSeconds: plan.burstSeconds,
      recoverySeconds: plan.recoverySeconds,
      totalSeconds: plan.totalSeconds,
      preAllocatedVUs: plan.preAllocatedVUs,
      maxVUs: plan.maxVUs,
    },
    bandPct: plan.bandPct,
    registry,
    phases,
    thresholds: data.thresholds ?? {},
    metrics: m,
    state: data.state ?? {},
  };
  const outPath = __ENV.SPIKE_SUMMARY_PATH || 'spike-summary.json';
  const text = [
    `Spike: base=${plan.baseSeconds}s@${plan.baseRate}/s burst=${plan.burstSeconds}s@${plan.burstRate}/s recovery=${plan.recoverySeconds}s@${plan.baseRate}/s total=${plan.totalSeconds}s band=±${plan.bandPct}%`,
    `base p95=${phases.base.p95Ms ?? 'n/a'} ms error=${phases.base.errorRate ?? 'n/a'}`,
    `burst p95=${phases.burst.p95Ms ?? 'n/a'} ms error=${phases.burst.errorRate ?? 'n/a'}`,
    `recovery p95=${phases.recovery.p95Ms ?? 'n/a'} ms error=${phases.recovery.errorRate ?? 'n/a'}`,
  ].join('\n');
  return {
    [outPath]: JSON.stringify(summary, null, 2),
    stdout: `${text}\n`,
  };
}
