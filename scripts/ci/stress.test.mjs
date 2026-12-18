import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RECOVERY_BAND_PCT,
  DEFAULT_SURVIVAL_ERROR_RATE,
  evaluateStress,
} from './stress-verdict.mjs';
import { evaluateBreakpoint } from './breakpoint-verdict.mjs';
import {
  STRESS_DEFAULT_AVERAGE_RATE,
  STRESS_DEFAULT_DURATION_SECONDS,
  STRESS_DEFAULT_RATE,
  STRESS_MAX_DURATION_SECONDS,
  STRESS_MIN_DURATION_SECONDS,
  extractPhase,
  resolveStressPlan,
} from '../../e2e/performance/stress-plan.js';
import {
  BREAKPOINT_MAX_DURATION_SECONDS,
  extractStep,
  resolveBreakpointPlan,
} from '../../e2e/performance/breakpoint-plan.js';

const STRESS_CLI = fileURLToPath(
  new URL('./stress-verdict.mjs', import.meta.url)
);
const BREAKPOINT_CLI = fileURLToPath(
  new URL('./breakpoint-verdict.mjs', import.meta.url)
);
const stressScript = readFileSync(
  new URL('../../e2e/performance/stress-test.js', import.meta.url),
  'utf8'
);
const breakpointScript = readFileSync(
  new URL('../../e2e/performance/breakpoint-test.js', import.meta.url),
  'utf8'
);
const stressWorkflow = parse(
  readFileSync(
    new URL('../../.github/workflows/stage8-stress.yml', import.meta.url),
    'utf8'
  )
);
const deployRaw = readFileSync(
  new URL('../../.github/workflows/deploy.yml', import.meta.url),
  'utf8'
);

function stressSummary({
  base = { p95Ms: 100, errorRate: 0.01, requests: 120 },
  stress = { p95Ms: 300, errorRate: 0.02, requests: 6000 },
  recovery = { p95Ms: 110, errorRate: 0.012, requests: 120 },
  scenario = {},
  metrics = {},
} = {}) {
  return {
    version: 1,
    kind: 'stage8-stress-summary',
    scenario: {
      averageRate: 20,
      stressRate: 40,
      baseSeconds: 60,
      durationSeconds: 600,
      recoverySeconds: 60,
      ...scenario,
    },
    phases: { base, stress, recovery },
    metrics: {
      dropped_iterations: { values: { count: 0 } },
      ...metrics,
    },
  };
}

function breakpointSummary(steps) {
  return {
    version: 1,
    kind: 'stage8-breakpoint-summary',
    scenario: { p95Ms: 500, errorRate: 0.05 },
    steps: steps.map((step, index) => ({
      index,
      targetRate: 10 + (index + 1) * 10,
      p95Ms: 100,
      errorRate: 0.01,
      requests: 100,
      ...step,
    })),
    metrics: { dropped_iterations: { values: { count: 0 } } },
  };
}

describe('stress plan and phase extraction (pure helper)', () => {
  it('defaults to load > average for 5-60 min with base/stress/recovery phases', () => {
    const plan = resolveStressPlan({});
    expect(plan.averageRate).toBe(STRESS_DEFAULT_AVERAGE_RATE);
    expect(plan.stressRate).toBe(STRESS_DEFAULT_RATE);
    expect(plan.stressRate).toBeGreaterThan(plan.averageRate);
    expect(plan.durationSeconds).toBe(STRESS_DEFAULT_DURATION_SECONDS);
    expect(plan.durationSeconds).toBeGreaterThanOrEqual(
      STRESS_MIN_DURATION_SECONDS
    );
    expect(plan.durationSeconds).toBeLessThanOrEqual(
      STRESS_MAX_DURATION_SECONDS
    );
    expect(plan.totalSeconds).toBe(
      plan.baseSeconds + plan.durationSeconds + plan.recoverySeconds
    );
  });

  it('rejects duration outside 5-60 min, load <= average and invalid VUs', () => {
    expect(() => resolveStressPlan({ STRESS_DURATION_SECONDS: '299' })).toThrow(
      '5 y 60 min'
    );
    expect(() =>
      resolveStressPlan({ STRESS_DURATION_SECONDS: '3601' })
    ).toThrow('5 y 60 min');
    expect(() => resolveStressPlan({ STRESS_DURATION_SECONDS: 'abc' })).toThrow(
      'STRESS_DURATION_SECONDS'
    );
    expect(() =>
      resolveStressPlan({ STRESS_AVERAGE_RATE: '40', STRESS_RATE: '40' })
    ).toThrow('carga > promedio');
    expect(() =>
      resolveStressPlan({ STRESS_AVERAGE_RATE: '50', STRESS_RATE: '20' })
    ).toThrow('carga > promedio');
    expect(() =>
      resolveStressPlan({ STRESS_VUS: '50', STRESS_MAX_VUS: '10' })
    ).toThrow('STRESS_MAX_VUS');
  });

  it('extracts per-phase p95/error/requests from tagged k6 submetrics', () => {
    const metrics = {
      'http_req_duration{phase:stress}': {
        values: { 'p(95)': 320, count: 6000 },
      },
      'http_req_failed{phase:stress}': { values: { rate: 0.02 } },
      'http_req_duration{phase:base}': { values: { 'p(95)': 95 } },
      'http_req_failed{phase:base}': { values: { rate: 0.01 } },
      'http_reqs{phase:base}': { values: { count: 120 } },
    };
    expect(extractPhase(metrics, 'stress')).toEqual({
      p95Ms: 320,
      errorRate: 0.02,
      requests: 6000,
    });
    expect(extractPhase(metrics, 'base')).toEqual({
      p95Ms: 95,
      errorRate: 0.01,
      requests: 120,
    });
    expect(extractPhase(metrics, 'recovery')).toEqual({
      p95Ms: null,
      errorRate: null,
      requests: null,
    });
  });
});

describe('breakpoint plan and step extraction (pure helper)', () => {
  it('builds stepped ramp from start to max within 60 min', () => {
    const plan = resolveBreakpointPlan({});
    expect(plan.startRate).toBe(10);
    expect(plan.maxRate).toBe(200);
    expect(plan.steps).toBe(10);
    expect(plan.stepSeconds).toBe(60);
    expect(plan.totalSeconds).toBe(600);
    expect(plan.stepRates).toHaveLength(10);
    expect(plan.stepRates[0]).toBe(29);
    expect(plan.stepRates[9]).toBe(200);
    expect(plan.stages[0]).toMatchObject({
      step: 0,
      targetRate: 29,
      durationSeconds: 60,
    });
  });

  it('rejects max <= start, invalid values and ramp > 60 min', () => {
    expect(() =>
      resolveBreakpointPlan({ BREAKPOINT_START_RATE: '200' })
    ).toThrow('BREAKPOINT_MAX_RATE');
    expect(() => resolveBreakpointPlan({ BREAKPOINT_STEPS: '0' })).toThrow(
      'BREAKPOINT_STEPS'
    );
    expect(() =>
      resolveBreakpointPlan({
        BREAKPOINT_STEPS: '40',
        BREAKPOINT_STEP_SECONDS: '120',
      })
    ).toThrow(String(BREAKPOINT_MAX_DURATION_SECONDS));
    expect(() =>
      resolveBreakpointPlan({ BREAKPOINT_VUS: '500', BREAKPOINT_MAX_VUS: '10' })
    ).toThrow('BREAKPOINT_MAX_VUS');
  });

  it('extracts per-step p95/error/requests from tagged k6 submetrics', () => {
    const metrics = {
      'http_req_duration{step:2}': { values: { 'p(95)': 180, count: 3000 } },
      'http_req_failed{step:2}': { values: { rate: 0.005 } },
      'http_req_duration{step:3}': { values: { 'p(95)': 900 } },
      'http_req_failed{step:3}': { values: { rate: 0.2 } },
      'http_reqs{step:3}': { values: { count: 400 } },
    };
    expect(extractStep(metrics, 2)).toEqual({
      p95Ms: 180,
      errorRate: 0.005,
      requests: 3000,
    });
    expect(extractStep(metrics, 3)).toEqual({
      p95Ms: 900,
      errorRate: 0.2,
      requests: 400,
    });
    expect(extractStep(metrics, 9)).toEqual({
      p95Ms: null,
      errorRate: null,
      requests: null,
    });
  });
});

describe('stress and breakpoint k6 scripts + workflow contract', () => {
  it('stress script uses 3 phase-tagged scenarios and emits stress-summary.json', () => {
    expect(stressScript).toContain("executor: 'constant-arrival-rate'");
    expect(stressScript).toContain('resolveStressPlan(__ENV)');
    expect(stressScript).toContain('exec.scenario.name');
    expect(stressScript).toContain('{ tags: { phase } }');
    expect(stressScript).toContain('startTime: `${plan.baseSeconds}s`');
    expect(stressScript).toContain(
      'startTime: `${plan.baseSeconds + plan.durationSeconds}s`'
    );
    expect(stressScript).toContain(
      "dropped_iterations: [{ threshold: 'count==0'"
    );
    expect(stressScript).toContain('STAGING_URL es obligatorio');
    expect(stressScript).toContain('STRESS_PATH es obligatorio');
    expect(stressScript).toContain('stage8-stress-summary');
    expect(stressScript).toContain('advisory: true');
    expect(stressScript).toContain("gate: 'none'");
    expect(stressScript).toContain(
      "__ENV.STRESS_SUMMARY_PATH || 'stress-summary.json'"
    );
  });

  it('breakpoint script uses ramping-arrival-rate with step tags and no gate', () => {
    expect(breakpointScript).toContain("executor: 'ramping-arrival-rate'");
    expect(breakpointScript).toContain('resolveBreakpointPlan(__ENV)');
    expect(breakpointScript).toContain('exec.state.testRunDurationMs');
    expect(breakpointScript).toContain('tags: { step: String(step) }');
    expect(breakpointScript).toContain('stepThresholds');
    expect(breakpointScript).toContain('stage8-breakpoint-summary');
    expect(breakpointScript).toContain('advisory: true');
    expect(breakpointScript).toContain("gate: 'none'");
    expect(breakpointScript).toContain(
      "__ENV.BREAKPOINT_SUMMARY_PATH || 'breakpoint-summary.json'"
    );
    expect(breakpointScript).not.toContain('http_req_failed: [');
  });

  it('workflow runs stress on weekly schedule/manual and breakpoint only via workflow_dispatch', () => {
    const on = stressWorkflow.on;
    expect(on.schedule?.[0]?.cron).toBe('0 4 * * 0');
    expect(on.workflow_dispatch).toBeTruthy();
    const modeInput = on.workflow_dispatch.inputs.mode;
    expect(modeInput.type).toBe('choice');
    expect(modeInput.options).toEqual(['stress', 'breakpoint']);

    const stressJob = stressWorkflow.jobs['performance-stress'];
    expect(stressJob).toBeTruthy();
    expect(String(stressJob.if)).toContain("github.event_name == 'schedule'");
    expect(String(stressJob.if)).toContain("inputs.mode != 'breakpoint'");
    expect(stressJob['timeout-minutes']).toBeLessThanOrEqual(90);
    expect(stressJob.concurrency).toMatchObject({
      group: 'deploy-staging',
      'cancel-in-progress': false,
    });
    const stressText = JSON.stringify(stressJob);
    expect(stressText).toContain('mise install --locked');
    expect(stressText).toContain('aqua:grafana/k6@2.4.0');
    expect(stressText).not.toContain('grafana/k6-action');
    expect(stressText).toContain('e2e/performance/stress-test.js');
    expect(stressText).toContain('scripts/ci/stress-verdict.mjs');
    expect(stressText).toContain('stress-summary.json');
    expect(stressText).toContain('stress-verdict.json');
    expect(stressText).toContain('perf-run-record.json');
    expect(stressText).toContain('evidence-performance-stress-');
    expect(stressText).toContain('300-3600');
    const upload = stressJob.steps.find((step) =>
      String(step.with?.name ?? '').includes('evidence-performance-stress-')
    );
    expect(upload?.if).toBe('always()');
    expect(upload?.with?.['retention-days']).toBe(90);

    const breakpointJob = stressWorkflow.jobs['performance-breakpoint'];
    expect(breakpointJob).toBeTruthy();
    expect(String(breakpointJob.if)).toContain(
      "github.event_name == 'workflow_dispatch'"
    );
    expect(String(breakpointJob.if)).toContain("inputs.mode == 'breakpoint'");
    expect(breakpointJob['timeout-minutes']).toBeLessThanOrEqual(90);
    const breakpointText = JSON.stringify(breakpointJob);
    expect(breakpointText).toContain('e2e/performance/breakpoint-test.js');
    expect(breakpointText).toContain('scripts/ci/breakpoint-verdict.mjs');
    expect(breakpointText).toContain('evidence-performance-breakpoint-');
    expect(breakpointText).toContain('perf-run-record.json');
    const bpUpload = breakpointJob.steps.find((step) =>
      String(step.with?.name ?? '').includes('evidence-performance-breakpoint-')
    );
    expect(bpUpload?.if).toBe('always()');

    // Advisory: no se registra en el agregador bloqueante ni añade schedule a deploy.yml.
    expect(deployRaw).not.toContain('schedule:');
    expect(deployRaw).not.toContain('performance-stress');
    expect(deployRaw).not.toContain('performance-breakpoint');
    expect(stressWorkflow.jobs['stage8-performance-complete']).toBeUndefined();
  });
});

describe('stress evidence (advisory by design, no gate)', () => {
  it('records SURVIVED when stress survives and recovery returns to base band', () => {
    const result = evaluateStress({ summary: stressSummary() });
    expect(result.status).toBe('SURVIVED');
    expect(result.advisory).toBe(true);
    expect(result.gate).toBe('none');
    expect(result.blocking).toBe(false);
    expect(result.survival.survived).toBe(true);
    expect(result.survival.recovered).toBe(true);
    expect(result.recoveryBandPct).toBe(DEFAULT_RECOVERY_BAND_PCT);
    expect(result.survivalErrorRate).toBe(DEFAULT_SURVIVAL_ERROR_RATE);
  });

  it('records DEGRADED when stress does not survive (error rate or dropped iterations)', () => {
    const highError = evaluateStress({
      summary: stressSummary({
        stress: { p95Ms: 300, errorRate: 0.3, requests: 6000 },
      }),
    });
    expect(highError.status).toBe('DEGRADED');
    expect(highError.survival.survived).toBe(false);
    expect(highError.advisory).toBe(true);

    const dropped = evaluateStress({
      summary: stressSummary({
        metrics: { dropped_iterations: { values: { count: 12 } } },
      }),
    });
    expect(dropped.status).toBe('DEGRADED');
    expect(dropped.issues.join(' ')).toContain('dropped_iterations');
  });

  it('records NOT_RECOVERED when recovery stays outside the base band', () => {
    const result = evaluateStress({
      summary: stressSummary({
        recovery: { p95Ms: 200, errorRate: 0.012, requests: 120 },
      }),
    });
    expect(result.status).toBe('NOT_RECOVERED');
    expect(result.survival.survived).toBe(true);
    expect(result.survival.recovered).toBe(false);
    expect(result.survival.p95.within).toBe(false);
    expect(result.issues.join(' ')).toContain('p95 de recuperación');
  });

  it('respects configurable survival error rate and recovery band', () => {
    const result = evaluateStress({
      summary: stressSummary({
        stress: { p95Ms: 300, errorRate: 0.15, requests: 6000 },
        recovery: { p95Ms: 130, errorRate: 0.012, requests: 120 },
      }),
      survivalErrorRate: 0.2,
      recoveryBandPct: 40,
    });
    expect(result.status).toBe('SURVIVED');
    expect(result.survivalErrorRate).toBe(0.2);
    expect(result.recoveryBandPct).toBe(40);
  });

  it('flags INVALID_RUN for duration outside 5-60 min or load <= average', () => {
    const tooShort = evaluateStress({
      summary: stressSummary({ scenario: { durationSeconds: 120 } }),
    });
    expect(tooShort.status).toBe('INVALID_RUN');
    expect(tooShort.durationValid).toBe(false);
    expect(tooShort.issues.join(' ')).toContain('5-60 min');

    const notAboveAverage = evaluateStress({
      summary: stressSummary({ scenario: { stressRate: 20 } }),
    });
    expect(notAboveAverage.status).toBe('INVALID_RUN');
    expect(notAboveAverage.issues.join(' ')).toContain('carga > promedio');
  });

  it('returns NO_DATA (still advisory) without summary', () => {
    const result = evaluateStress({ summary: null });
    expect(result.status).toBe('NO_DATA');
    expect(result.advisory).toBe(true);
    expect(result.gate).toBe('none');
  });

  it('CLI writes stress-verdict.json + stress run record and always exits 0', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stress-cli-'));
    const summaryPath = path.join(dir, 'stress-summary.json');
    const outPath = path.join(dir, 'stress-verdict.json');
    const recordPath = path.join(dir, 'perf-run-record.json');
    fs.writeFileSync(
      summaryPath,
      JSON.stringify(
        stressSummary({
          stress: { p95Ms: 500, errorRate: 0.5, requests: 6000 },
        })
      )
    );

    execFileSync(
      process.execPath,
      [
        STRESS_CLI,
        '--summary',
        summaryPath,
        '--out',
        outPath,
        '--run-record',
        recordPath,
        '--survival-error-rate',
        '0.10',
        '--recovery-band-pct',
        '25',
        '--commit',
        'abc123',
        '--digest',
        'sha256:abc',
        '--version-line',
        '1.0',
        '--runner',
        'runner-1',
        '--date',
        '2026-01-15T12:00:00.000Z',
      ],
      { stdio: 'pipe' }
    );
    const verdict = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    expect(verdict.kind).toBe('stage8-stress-verdict');
    expect(verdict.status).toBe('DEGRADED');
    expect(verdict.advisory).toBe(true);
    expect(verdict.blocking).toBe(false);
    const record = JSON.parse(fs.readFileSync(recordPath, 'utf8'));
    expect(record).toMatchObject({
      kind: 'perf-run-record',
      type: 'stress',
      commit: 'abc123',
      versionLine: '1.0',
      advisory: true,
      gate: 'none',
      blocking: false,
      verdict: 'DEGRADED',
    });
    expect(record.files['stress-verdict.json']).toBeTruthy();
    expect(record.files['stress-summary.json']).toBeTruthy();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('breakpoint evidence (capacity, advisory, no gate)', () => {
  it('estimates capacity at the last sustainable step before the first failure', () => {
    const summary = breakpointSummary([
      { p95Ms: 100, errorRate: 0.01 },
      { p95Ms: 120, errorRate: 0.01 },
      { p95Ms: 200, errorRate: 0.02 },
      { p95Ms: 900, errorRate: 0.01 },
      { p95Ms: 100, errorRate: 0.01 },
    ]);
    const result = evaluateBreakpoint({ summary });
    expect(result.status).toBe('INFORMATIVE');
    expect(result.advisory).toBe(true);
    expect(result.gate).toBe('none');
    expect(result.blocking).toBe(false);
    expect(result.capacityEstimate).toMatchObject({
      index: 2,
      ratePerSecond: 40,
    });
    expect(result.breakpoint).toMatchObject({
      index: 3,
      ratePerSecond: 50,
    });
    expect(result.breakpoint.reasons.join(' ')).toContain('p95');
    expect(result.steps[4].sustainable).toBe(true);
  });

  it('reports no breakpoint observed when all steps are sustainable', () => {
    const summary = breakpointSummary([
      { p95Ms: 100, errorRate: 0.01 },
      { p95Ms: 150, errorRate: 0.02 },
    ]);
    const result = evaluateBreakpoint({ summary });
    expect(result.breakpoint).toBeNull();
    expect(result.capacityEstimate).toMatchObject({
      index: 1,
      ratePerSecond: 30,
    });
  });

  it('reports null capacity when the first step fails and notes errors', () => {
    const summary = breakpointSummary([
      { p95Ms: 100, errorRate: 0.2 },
      { p95Ms: 100, errorRate: 0.01 },
    ]);
    const result = evaluateBreakpoint({ summary });
    expect(result.capacityEstimate).toBeNull();
    expect(result.breakpoint.index).toBe(0);
    expect(result.breakpoint.reasons.join(' ')).toContain('error rate');
  });

  it('notes dropped iterations and treats steps without traffic as not sustainable', () => {
    const summary = breakpointSummary([
      { p95Ms: 100, errorRate: 0.01, requests: 100 },
      { p95Ms: 100, errorRate: 0.01, requests: 0 },
    ]);
    summary.metrics.dropped_iterations.values.count = 5;
    const result = evaluateBreakpoint({ summary });
    expect(result.issues.join(' ')).toContain('dropped_iterations');
    expect(result.capacityEstimate.index).toBe(0);
    expect(result.breakpoint.reasons.join(' ')).toContain('sin requests');
  });

  it('returns NO_DATA (advisory) without summary', () => {
    const result = evaluateBreakpoint({ summary: null });
    expect(result.status).toBe('NO_DATA');
    expect(result.advisory).toBe(true);
    expect(result.gate).toBe('none');
  });

  it('CLI writes breakpoint-verdict.json + breakpoint run record and always exits 0', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'breakpoint-cli-'));
    const summaryPath = path.join(dir, 'breakpoint-summary.json');
    const outPath = path.join(dir, 'breakpoint-verdict.json');
    const recordPath = path.join(dir, 'perf-run-record.json');
    fs.writeFileSync(
      summaryPath,
      JSON.stringify(
        breakpointSummary([
          { p95Ms: 100, errorRate: 0.01 },
          { p95Ms: 900, errorRate: 0.01 },
        ])
      )
    );

    execFileSync(
      process.execPath,
      [
        BREAKPOINT_CLI,
        '--summary',
        summaryPath,
        '--out',
        outPath,
        '--run-record',
        recordPath,
        '--p95-ms',
        '500',
        '--error-rate',
        '0.05',
        '--commit',
        'abc123',
        '--digest',
        'sha256:abc',
        '--version-line',
        '1.0',
        '--runner',
        'runner-1',
        '--date',
        '2026-01-15T12:00:00.000Z',
      ],
      { stdio: 'pipe' }
    );
    const verdict = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    expect(verdict.kind).toBe('stage8-breakpoint-verdict');
    expect(verdict.status).toBe('INFORMATIVE');
    expect(verdict.capacityEstimate.index).toBe(0);
    expect(verdict.breakpoint.index).toBe(1);
    const record = JSON.parse(fs.readFileSync(recordPath, 'utf8'));
    expect(record).toMatchObject({
      kind: 'perf-run-record',
      type: 'breakpoint',
      advisory: true,
      gate: 'none',
      blocking: false,
      verdict: 'INFORMATIVE',
    });
    expect(record.files['breakpoint-verdict.json']).toBeTruthy();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
