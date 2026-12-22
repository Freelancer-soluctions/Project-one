import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BAND_PCT,
  SPIKE_DEFAULT_TOTAL_SECONDS,
  SPIKE_MAX_DURATION_SECONDS,
  computeBand,
  evaluateSpike,
  withinBand,
} from './spike-verdict.mjs';
import {
  SPIKE_DEFAULT_BURST_RATE,
  SPIKE_DEFAULT_BASE_RATE,
  extractPhase,
  resolveSpikePlan,
} from '../../e2e/performance/spike-band.js';
import { evaluateStageAggregator } from './stage-aggregator-verdict.mjs';

const CLI = fileURLToPath(new URL('./spike-verdict.mjs', import.meta.url));
const spikeScript = readFileSync(
  new URL('../../e2e/performance/spike-test.js', import.meta.url),
  'utf8'
);
const deployWorkflow = parse(
  readFileSync(
    new URL('../../.github/workflows/deploy.yml', import.meta.url),
    'utf8'
  )
);

function makeSummary({
  base = { p95Ms: 100, errorRate: 0.01, requests: 1200 },
  burst = { p95Ms: 400, errorRate: 0.03, requests: 3000 },
  recovery = { p95Ms: 105, errorRate: 0.0105, requests: 2400 },
  scenario = {},
  metrics = {},
} = {}) {
  return {
    version: 1,
    kind: 'stage8-spike-summary',
    scenario: {
      baseRate: 10,
      burstRate: 50,
      baseSeconds: 120,
      burstSeconds: 60,
      recoverySeconds: 240,
      totalSeconds: 420,
      preAllocatedVUs: 20,
      maxVUs: 150,
      ...scenario,
    },
    bandPct: 10,
    registry: {
      digest: 'sha256:abc',
      commit: 'abc123',
      runner: 'runner-1',
      date: '2026-01-15T12:00:00.000Z',
      versionLine: '1.0',
    },
    phases: { base, burst, recovery },
    metrics: {
      dropped_iterations: { values: { count: 0 } },
      ...metrics,
    },
  };
}

describe('spike plan and phase extraction (pure helper)', () => {
  it('defaults to ~7 min: base -> burst -> recovery with ±10% band', () => {
    const plan = resolveSpikePlan({});
    expect(plan.baseSeconds).toBe(120);
    expect(plan.burstSeconds).toBe(60);
    expect(plan.recoverySeconds).toBe(240);
    expect(plan.totalSeconds).toBe(SPIKE_DEFAULT_TOTAL_SECONDS);
    expect(plan.totalSeconds).toBe(420);
    expect(plan.bandPct).toBe(10);
    expect(plan.burstRate).toBe(SPIKE_DEFAULT_BURST_RATE);
    expect(plan.baseRate).toBe(SPIKE_DEFAULT_BASE_RATE);
    expect(plan.burstRate).toBeGreaterThan(plan.baseRate);
  });

  it('rejects invalid durations, duration > cap, burst <= base and invalid VUs', () => {
    expect(() => resolveSpikePlan({ SPIKE_BASE_SECONDS: '0' })).toThrow(
      'SPIKE_BASE_SECONDS'
    );
    expect(() => resolveSpikePlan({ SPIKE_BURST_SECONDS: 'abc' })).toThrow(
      'SPIKE_BURST_SECONDS'
    );
    expect(() =>
      resolveSpikePlan({
        SPIKE_BASE_SECONDS: '500',
        SPIKE_BURST_SECONDS: '100',
        SPIKE_RECOVERY_SECONDS: '400',
      })
    ).toThrow(String(SPIKE_MAX_DURATION_SECONDS));
    expect(() =>
      resolveSpikePlan({ SPIKE_BASE_RATE: '20', SPIKE_BURST_RATE: '10' })
    ).toThrow('SPIKE_BURST_RATE');
    expect(() =>
      resolveSpikePlan({ SPIKE_VUS: '50', SPIKE_MAX_VUS: '10' })
    ).toThrow('SPIKE_MAX_VUS');
  });

  it('extracts per-phase p95/error/requests from tagged k6 submetrics', () => {
    const metrics = {
      'http_req_duration{phase:base}': {
        values: { 'p(95)': 98.5, count: 1200 },
      },
      'http_req_failed{phase:base}': { values: { rate: 0.01 } },
      'http_req_duration{phase:recovery}': {
        values: { 'p(95)': 102 },
      },
      'http_req_failed{phase:recovery}': { values: { rate: 0.0102 } },
      'http_reqs{phase:recovery}': { values: { count: 2400 } },
    };
    expect(extractPhase(metrics, 'base')).toEqual({
      p95Ms: 98.5,
      errorRate: 0.01,
      requests: 1200,
    });
    expect(extractPhase(metrics, 'recovery')).toEqual({
      p95Ms: 102,
      errorRate: 0.0102,
      requests: 2400,
    });
    expect(extractPhase(metrics, 'burst')).toEqual({
      p95Ms: null,
      errorRate: null,
      requests: null,
    });
  });
});

describe('spike k6 script and workflow contract', () => {
  it('k6 script runs 3 phase-tagged scenarios and emits spike-summary.json', () => {
    expect(spikeScript).toContain("executor: 'constant-arrival-rate'");
    expect(spikeScript).toContain('resolveSpikePlan(__ENV)');
    expect(spikeScript).toContain('exec.scenario.name');
    expect(spikeScript).toContain('{ tags: { phase } }');
    expect(spikeScript).toContain('http_req_duration{phase:${phase}}');
    expect(spikeScript).toContain('http_req_failed{phase:${phase}}');
    expect(spikeScript).toContain("startTime: '0s'");
    expect(spikeScript).toContain('startTime: `${plan.baseSeconds}s`');
    expect(spikeScript).toContain(
      'startTime: `${plan.baseSeconds + plan.burstSeconds}s`'
    );
    expect(spikeScript).toContain(
      "dropped_iterations: [{ threshold: 'count==0'"
    );
    expect(spikeScript).toContain('STAGING_URL es obligatorio');
    expect(spikeScript).toContain('SPIKE_PATH es obligatorio');
    expect(spikeScript).toContain('stage8-spike-summary');
    expect(spikeScript).toContain(
      "__ENV.SPIKE_SUMMARY_PATH || 'spike-summary.json'"
    );
    expect(spikeScript).toContain('export function handleSummary');
  });

  it('deploy.yml registers performance-spike-test as blocking job wired to stage8-performance', () => {
    const job = deployWorkflow.jobs['performance-spike-test'];
    expect(job).toBeTruthy();
    expect(job.needs).toEqual(['stage7-complete', 'deploy-staging']);
    expect(String(job.if)).toContain(
      "needs.stage7-complete.result == 'success'"
    );
    expect(job['timeout-minutes']).toBeLessThanOrEqual(30);
    expect(job.concurrency).toMatchObject({
      group: 'deploy-staging',
      'cancel-in-progress': false,
    });
    const text = JSON.stringify(job);
    expect(text).toContain('mise install --locked');
    expect(text).toContain('aqua:grafana/k6@2.4.0');
    expect(text).not.toContain('grafana/k6-action');
    expect(text).toContain('e2e/performance/spike-test.js');
    expect(text).toContain('e2e/performance/spike-band.js');
    expect(text).toContain('scripts/ci/spike-verdict.mjs');
    expect(text).toContain('SPIKE_BAND_PCT');
    expect(text).toContain('spike-summary.json');
    expect(text).toContain('spike-verdict.json');
    expect(text).toContain('evidence-performance-spike-test-');
    const upload = job.steps.find((step) =>
      String(step.with?.name ?? '').includes('evidence-performance-spike-test-')
    );
    expect(upload?.if).toBe('always()');
    expect(upload?.with?.['retention-days']).toBe(30);

    const agg = deployWorkflow.jobs['stage8-performance-complete'];
    expect(agg.needs).toContain('performance-spike-test');
  });

  it('aggregator does not authorize an unauthorized skip of the spike job', () => {
    const problematic = evaluateStageAggregator({
      mode: 'stage8-performance',
      needs: {
        'performance-perf-smoke': { result: 'success' },
        'performance-spike-test': { result: 'skipped' },
      },
    });
    expect(problematic).toEqual(['performance-spike-test: skipped']);

    const ok = evaluateStageAggregator({
      mode: 'stage8-performance',
      needs: {
        'performance-perf-smoke': { result: 'success' },
        'performance-spike-test': { result: 'success' },
      },
    });
    expect(ok).toEqual([]);
  });
});

describe('spike verdict: recovery within base band ±10% (post-run)', () => {
  it('passes when recovery p95 and error rate return within ±10% of base', () => {
    const result = evaluateSpike({ summary: makeSummary() });
    expect(result.status).toBe('PASS');
    expect(result.errors).toEqual([]);
    expect(result.bandPct).toBe(DEFAULT_BAND_PCT);
    expect(result.p95.within).toBe(true);
    expect(result.error.within).toBe(true);
    expect(result.durationSeconds).toBe(420);
    expect(result.phases.burst.p95Ms).toBe(400);
  });

  it('accepts values exactly on the band boundaries', () => {
    const result = evaluateSpike({
      summary: makeSummary({
        base: { p95Ms: 100, errorRate: 0.01 },
        recovery: { p95Ms: 110, errorRate: 0.011 },
      }),
    });
    expect(result.status).toBe('PASS');
    expect(result.p95.band).toMatchObject({ min: 90, max: 110 });
    expect(result.error.band).toMatchObject({ min: 0.009, max: 0.011 });
  });

  it('fails when p95 does not recover to the band', () => {
    const result = evaluateSpike({
      summary: makeSummary({
        recovery: { p95Ms: 130, errorRate: 0.01 },
      }),
    });
    expect(result.status).toBe('FAIL');
    expect(result.p95.within).toBe(false);
    expect(result.errors.join(' ')).toContain('p95');
  });

  it('fails when error rate does not recover to the band', () => {
    const result = evaluateSpike({
      summary: makeSummary({
        recovery: { p95Ms: 100, errorRate: 0.02 },
      }),
    });
    expect(result.status).toBe('FAIL');
    expect(result.error.within).toBe(false);
    expect(result.errors.join(' ')).toContain('error rate');
  });

  it('enforces the band on both sides (±10%)', () => {
    const result = evaluateSpike({
      summary: makeSummary({
        recovery: { p95Ms: 80, errorRate: 0.01 },
      }),
    });
    expect(result.status).toBe('FAIL');
    expect(result.p95.driftPct).toBe(-20);
    expect(result.p95.within).toBe(false);
  });

  it('does not gate the burst phase; only recovery vs base', () => {
    const result = evaluateSpike({
      summary: makeSummary({
        burst: { p95Ms: 900, errorRate: 0.2 },
      }),
    });
    expect(result.status).toBe('PASS');
  });

  it('uses configurable band pct (override or summary)', () => {
    const widened = evaluateSpike({
      summary: makeSummary({
        recovery: { p95Ms: 115, errorRate: 0.01 },
      }),
      bandPct: 20,
    });
    expect(widened.status).toBe('PASS');
    expect(widened.bandPct).toBe(20);

    const fromSummary = evaluateSpike({
      summary: makeSummary({
        recovery: { p95Ms: 88, errorRate: 0.01 },
        scenario: {},
      }),
    });
    expect(fromSummary.p95.band).toEqual({
      baseline: 100,
      bandPct: 10,
      min: 90,
      max: 110,
    });
    expect(fromSummary.status).toBe('FAIL');
  });

  it('treats a zero base error rate as band [0, 0]', () => {
    const pass = evaluateSpike({
      summary: makeSummary({
        base: { p95Ms: 100, errorRate: 0 },
        recovery: { p95Ms: 105, errorRate: 0 },
      }),
    });
    expect(pass.status).toBe('PASS');

    const fail = evaluateSpike({
      summary: makeSummary({
        base: { p95Ms: 100, errorRate: 0 },
        recovery: { p95Ms: 105, errorRate: 0.001 },
      }),
    });
    expect(fail.status).toBe('FAIL');
    expect(fail.error.within).toBe(false);
  });

  it('fails closed without summary, wrong kind, incomplete phases or invalid duration', () => {
    expect(evaluateSpike({ summary: null }).status).toBe('FAIL');
    expect(
      evaluateSpike({ summary: { ...makeSummary(), kind: 'other' } }).status
    ).toBe('FAIL');

    const missingRecovery = makeSummary();
    delete missingRecovery.phases.recovery;
    const missing = evaluateSpike({ summary: missingRecovery });
    expect(missing.status).toBe('FAIL');
    expect(missing.errors.join(' ')).toContain('fase recovery');

    const invalidDuration = evaluateSpike({
      summary: makeSummary({ scenario: { baseSeconds: 0 } }),
    });
    expect(invalidDuration.status).toBe('FAIL');
    expect(invalidDuration.errors.join(' ')).toContain('fases del spike');

    const tooLong = evaluateSpike({
      summary: makeSummary({
        scenario: { baseSeconds: 500, burstSeconds: 100, recoverySeconds: 400 },
      }),
    });
    expect(tooLong.status).toBe('FAIL');
    expect(tooLong.errors.join(' ')).toContain(
      String(SPIKE_MAX_DURATION_SECONDS)
    );
  });

  it('fails when dropped_iterations > 0 (burst rate not sustained)', () => {
    const result = evaluateSpike({
      summary: makeSummary({
        metrics: { dropped_iterations: { values: { count: 3 } } },
      }),
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('dropped_iterations');
  });

  it('computeBand / withinBand helpers behave as expected', () => {
    expect(computeBand(100, 10)).toEqual({
      baseline: 100,
      bandPct: 10,
      min: 90,
      max: 110,
    });
    expect(withinBand(110, computeBand(100, 10))).toBe(true);
    expect(withinBand(110.01, computeBand(100, 10))).toBe(false);
    expect(computeBand(-1, 10)).toBeNull();
  });
});

describe('spike verdict CLI', () => {
  it('writes spike-verdict.json; exit 0 on PASS and 1 on FAIL', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spike-cli-'));
    const summaryPath = path.join(dir, 'spike-summary.json');
    const outPath = path.join(dir, 'spike-verdict.json');
    fs.writeFileSync(summaryPath, JSON.stringify(makeSummary()));

    execFileSync(
      process.execPath,
      [CLI, '--summary', summaryPath, '--out', outPath, '--band-pct', '10'],
      { stdio: 'pipe' }
    );
    const verdict = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    expect(verdict.kind).toBe('stage8-spike-verdict');
    expect(verdict.status).toBe('PASS');
    expect(verdict.p95.within).toBe(true);

    fs.writeFileSync(
      summaryPath,
      JSON.stringify(makeSummary({ recovery: { p95Ms: 200, errorRate: 0.05 } }))
    );
    let failed = false;
    try {
      execFileSync(
        process.execPath,
        [CLI, '--summary', summaryPath, '--out', outPath, '--band-pct', '10'],
        { stdio: 'pipe' }
      );
    } catch {
      failed = true;
    }
    expect(failed).toBe(true);
    const failedVerdict = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    expect(failedVerdict.status).toBe('FAIL');
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
