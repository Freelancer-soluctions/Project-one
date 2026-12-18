import http from 'k6/http';
import { check } from 'k6';
import { exec } from 'k6/execution';
import {
  STRESS_PHASES,
  extractPhase,
  resolveStressPlan,
} from './stress-plan.js';

/**
 * Stress test de Stage 8 (change `ci-stage8-stress-breakpoint`): informativo
 * + supervivencia (advisory por diseño, sin gate).
 *
 * - Fases etiquetadas por `phase: base|stress|recovery` vía `startTime`:
 *   `base` (carga promedio) -> `stress` (carga > promedio, 5–60 min) ->
 *   `recovery` (vuelta a carga promedio).
 * - Thresholds k6 solo de diagnóstico (`abortOnFail: false`): p95/error
 *   globales y `dropped_iterations count==0`; los submetrics por fase se
 *   declaran para que `handleSummary` los emita.
 * - El criterio "sobrevive y se recupera" se evalúa post-run en
 *   `scripts/ci/stress-verdict.mjs` y es evidencia informativa (nunca bloquea).
 * - Salida: `stress-summary.json` (`STRESS_SUMMARY_PATH`).
 */
const baseUrl = __ENV.STAGING_URL;
const stressPath =
  __ENV.STRESS_PATH || __ENV.AUTOSCALING_LOAD_PATH || __ENV.LOAD_PATH;

if (!baseUrl) throw new Error('STAGING_URL es obligatorio');
if (!stressPath) throw new Error('STRESS_PATH es obligatorio');

const plan = resolveStressPlan(__ENV);

const registry = {
  digest: __ENV.RUN_DIGEST || 'unknown',
  commit: __ENV.RUN_COMMIT || 'unknown',
  runner: __ENV.RUN_RUNNER || 'unknown',
  date: __ENV.RUN_DATE || new Date().toISOString(),
  versionLine: __ENV.RUN_VERSION_LINE || 'unknown',
};

const phaseThresholds = {};
for (const phase of STRESS_PHASES) {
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
      rate: plan.averageRate,
      timeUnit: '1s',
      duration: `${plan.baseSeconds}s`,
      preAllocatedVUs: plan.preAllocatedVUs,
      maxVUs: plan.maxVUs,
      startTime: '0s',
    },
    stress: {
      executor: 'constant-arrival-rate',
      rate: plan.stressRate,
      timeUnit: '1s',
      duration: `${plan.durationSeconds}s`,
      preAllocatedVUs: plan.preAllocatedVUs,
      maxVUs: plan.maxVUs,
      startTime: `${plan.baseSeconds}s`,
    },
    recovery: {
      executor: 'constant-arrival-rate',
      rate: plan.averageRate,
      timeUnit: '1s',
      duration: `${plan.recoverySeconds}s`,
      preAllocatedVUs: plan.preAllocatedVUs,
      maxVUs: plan.maxVUs,
      startTime: `${plan.baseSeconds + plan.durationSeconds}s`,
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
  const res = http.get(`${baseUrl}${stressPath}`, { tags: { phase } });
  check(res, {
    [`status < 500 (${phase})`]: (r) => r.status < 500,
  });
}

export function handleSummary(data) {
  const m = data.metrics ?? {};
  const phases = {};
  for (const phase of STRESS_PHASES) {
    phases[phase] = extractPhase(m, phase);
  }
  const summary = {
    version: 1,
    kind: 'stage8-stress-summary',
    generatedAt: new Date().toISOString(),
    advisory: true,
    gate: 'none',
    scenario: {
      averageRate: plan.averageRate,
      stressRate: plan.stressRate,
      baseSeconds: plan.baseSeconds,
      durationSeconds: plan.durationSeconds,
      recoverySeconds: plan.recoverySeconds,
      totalSeconds: plan.totalSeconds,
      p95Ms: plan.p95Ms,
      errorRate: plan.errorRate,
      preAllocatedVUs: plan.preAllocatedVUs,
      maxVUs: plan.maxVUs,
    },
    registry,
    phases,
    thresholds: data.thresholds ?? {},
    metrics: m,
    state: data.state ?? {},
  };
  const outPath = __ENV.STRESS_SUMMARY_PATH || 'stress-summary.json';
  const text = [
    `Stress (advisory): base=${plan.baseSeconds}s@${plan.averageRate}/s stress=${plan.durationSeconds}s@${plan.stressRate}/s recovery=${plan.recoverySeconds}s@${plan.averageRate}/s`,
    `base p95=${phases.base.p95Ms ?? 'n/a'} ms error=${phases.base.errorRate ?? 'n/a'}`,
    `stress p95=${phases.stress.p95Ms ?? 'n/a'} ms error=${phases.stress.errorRate ?? 'n/a'}`,
    `recovery p95=${phases.recovery.p95Ms ?? 'n/a'} ms error=${phases.recovery.errorRate ?? 'n/a'}`,
    `dropped_iterations=${m.dropped_iterations?.values?.count ?? 0}`,
  ].join('\n');
  return {
    [outPath]: JSON.stringify(summary, null, 2),
    stdout: `${text}\n`,
  };
}
