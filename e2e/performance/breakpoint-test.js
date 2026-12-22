import http from 'k6/http';
import { check } from 'k6';
import { exec } from 'k6/execution';
import { extractStep, resolveBreakpointPlan } from './breakpoint-plan.js';

/**
 * Test de capacidad (breakpoint) de Stage 8 (change
 * `ci-stage8-stress-breakpoint`): solo `workflow_dispatch`, sin gate
 * (advisory por diseño; capacity/breakpoint discovery no tiene pass/fail
 * estable).
 *
 * - Executor `ramping-arrival-rate`: rampa escalonada de
 *   `BREAKPOINT_START_RATE` a `BREAKPOINT_MAX_RATE` en `BREAKPOINT_STEPS`
 *   pasos de `BREAKPOINT_STEP_SECONDS` (tope 60 min).
 * - Cada request lleva el tag `step` (escalón según
 *   `exec.state.testRunDurationMs`); los submetrics por `step` se declaran en
 *   `thresholds` para que `handleSummary` los emita.
 * - Sin thresholds de gate (solo `abortOnFail: false` informativos).
 * - Salida: `breakpoint-summary.json` (`BREAKPOINT_SUMMARY_PATH`); la
 *   estimación de capacidad es informativa en
 *   `scripts/ci/breakpoint-verdict.mjs`.
 */
const baseUrl = __ENV.STAGING_URL;
const breakpointPath =
  __ENV.BREAKPOINT_PATH || __ENV.AUTOSCALING_LOAD_PATH || __ENV.LOAD_PATH;

if (!baseUrl) throw new Error('STAGING_URL es obligatorio');
if (!breakpointPath) throw new Error('BREAKPOINT_PATH es obligatorio');

const plan = resolveBreakpointPlan(__ENV);

const registry = {
  digest: __ENV.RUN_DIGEST || 'unknown',
  commit: __ENV.RUN_COMMIT || 'unknown',
  runner: __ENV.RUN_RUNNER || 'unknown',
  date: __ENV.RUN_DATE || new Date().toISOString(),
  versionLine: __ENV.RUN_VERSION_LINE || 'unknown',
};

const stepThresholds = {
  dropped_iterations: [{ threshold: 'count>=0', abortOnFail: false }],
};
for (let i = 0; i < plan.steps; i += 1) {
  stepThresholds[`http_req_duration{step:${i}}`] = [
    { threshold: 'p(95)>=0', abortOnFail: false },
  ];
  stepThresholds[`http_req_failed{step:${i}}`] = [
    { threshold: 'rate>=0', abortOnFail: false },
  ];
}

export const options = {
  tags: { ...registry },
  scenarios: {
    breakpoint: {
      executor: 'ramping-arrival-rate',
      startRate: plan.startRate,
      timeUnit: '1s',
      preAllocatedVUs: plan.preAllocatedVUs,
      maxVUs: plan.maxVUs,
      stages: plan.stages.map((stage) => ({
        target: stage.targetRate,
        duration: `${stage.durationSeconds}s`,
      })),
    },
  },
  thresholds: stepThresholds,
};

export default function () {
  const elapsedSeconds = exec.state.testRunDurationMs / 1000;
  const step = Math.min(
    plan.steps - 1,
    Math.max(0, Math.floor(elapsedSeconds / plan.stepSeconds))
  );
  const res = http.get(`${baseUrl}${breakpointPath}`, {
    tags: { step: String(step) },
  });
  check(res, {
    [`status < 500 (step ${step})`]: (r) => r.status < 500,
  });
}

export function handleSummary(data) {
  const m = data.metrics ?? {};
  const steps = plan.stepRates.map((targetRate, index) => ({
    index,
    targetRate,
    ...extractStep(m, index),
  }));
  const summary = {
    version: 1,
    kind: 'stage8-breakpoint-summary',
    generatedAt: new Date().toISOString(),
    advisory: true,
    gate: 'none',
    scenario: {
      startRate: plan.startRate,
      maxRate: plan.maxRate,
      steps: plan.steps,
      stepSeconds: plan.stepSeconds,
      totalSeconds: plan.totalSeconds,
      p95Ms: plan.p95Ms,
      errorRate: plan.errorRate,
      preAllocatedVUs: plan.preAllocatedVUs,
      maxVUs: plan.maxVUs,
      stepRates: plan.stepRates,
    },
    registry,
    steps,
    thresholds: data.thresholds ?? {},
    metrics: m,
    state: data.state ?? {},
  };
  const outPath = __ENV.BREAKPOINT_SUMMARY_PATH || 'breakpoint-summary.json';
  const text = [
    `Breakpoint (advisory, sin gate): ${plan.startRate}->${plan.maxRate}/s en ${plan.steps} pasos x ${plan.stepSeconds}s`,
    ...steps.map(
      (step) =>
        `step ${step.index} rate=${step.targetRate}/s p95=${step.p95Ms ?? 'n/a'} ms error=${step.errorRate ?? 'n/a'} requests=${step.requests ?? 'n/a'}`
    ),
    `dropped_iterations=${m.dropped_iterations?.values?.count ?? 0}`,
  ].join('\n');
  return {
    [outPath]: JSON.stringify(summary, null, 2),
    stdout: `${text}\n`,
  };
}
