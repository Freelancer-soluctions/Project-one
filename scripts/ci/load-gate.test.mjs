import fs, { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  WARN_ONLY_RUNS,
  buildBaseline,
  evaluateLoadGate,
  extractMetrics,
} from './load-gate-verdict.mjs';
import { evaluateStageAggregator } from './stage-aggregator-verdict.mjs';

const CLI = fileURLToPath(new URL('./load-gate-verdict.mjs', import.meta.url));
const deploy = parse(
  readFileSync(
    new URL('../../.github/workflows/deploy.yml', import.meta.url),
    'utf8'
  )
);
const loadScript = readFileSync(
  new URL('../../e2e/performance/load-test.js', import.meta.url),
  'utf8'
);
const smokeScript = readFileSync(
  new URL('../../e2e/performance/perf-smoke.js', import.meta.url),
  'utf8'
);

const thresholds = { p95Ms: 500, errorRate: 0.05 };

function summary(overrides = {}) {
  const metrics = {
    http_req_duration: { values: { 'p(95)': 220 } },
    http_req_failed: { values: { rate: 0.01 } },
    dropped_iterations: { values: { count: 0 } },
    http_429: { values: { count: 0 } },
    http_reqs: { values: { count: 1200, rate: 20 } },
    ...overrides,
  };
  return { version: 1, kind: 'stage8-load-summary', metrics };
}

describe('load test script contract', () => {
  it('uses constant-arrival-rate with 5-60 min duration clamp', () => {
    expect(loadScript).toContain("executor: 'constant-arrival-rate'");
    expect(loadScript).toContain('Math.min(3600, Math.max(300, rawDuration))');
    expect(loadScript).toContain('preAllocatedVUs');
    expect(loadScript).toContain('maxVUs');
  });

  it('has p95, error rate and dropped_iterations thresholds', () => {
    expect(loadScript).toContain('p(95)<${p95Ms}');
    expect(loadScript).toContain('rate<${errorRate}');
    expect(loadScript).toContain(
      "dropped_iterations: [{ threshold: 'count==0'"
    );
  });

  it('counts 429 with a dedicated Counter (not http_req_failed) and uses abortOnFail + delayAbortEval', () => {
    expect(loadScript).toContain("new Counter('http_429')");
    expect(loadScript).toContain('http429.add(1)');
    expect(loadScript).toContain('expectedStatuses');
    expect(loadScript).toContain('abortOnFail: true');
    expect(loadScript).toContain("delayAbortEval: '30s'");
    expect(loadScript).toContain("http_429: [{ threshold: 'count==0'");
  });

  it('emits summary.json via handleSummary and smoke stays minimal', () => {
    expect(loadScript).toContain('export function handleSummary');
    expect(loadScript).toContain("__ENV.PERF_SUMMARY_PATH || 'summary.json'");
    expect(smokeScript).toContain('vus: 1');
    expect(smokeScript).toContain("duration: '10s'");
    expect(smokeScript).toContain('STAGING_URL es obligatorio');
    expect(smokeScript).toContain('LOAD_PATH es obligatorio');
  });
});

describe('load gate verdict and ratchet', () => {
  it('passes when p95, error rate, dropped_iterations and 429 are within bounds', () => {
    const result = evaluateLoadGate({
      summary: summary(),
      thresholds,
      priorRuns: 5,
    });
    expect(result.status).toBe('PASS');
    expect(result.blocking).toBe(false);
    expect(result.successfulRuns).toBe(6);
    expect(result.errors).toEqual([]);
  });

  it('is warn-only (non-blocking) while fewer than 3 successful runs exist', () => {
    expect(WARN_ONLY_RUNS).toBe(3);
    const failing = summary({
      http_req_duration: { values: { 'p(95)': 900 } },
    });
    const result = evaluateLoadGate({
      summary: failing,
      thresholds,
      priorRuns: 2,
    });
    expect(result.status).toBe('WARN-ONLY');
    expect(result.warnOnly).toBe(true);
    expect(result.blocking).toBe(false);
    expect(result.successfulRuns).toBe(2);
    expect(result.errors.join(' ')).toContain('p95');
  });

  it('blocks (FAIL) when >= 3 successful runs and thresholds fail', () => {
    const failing = summary({
      http_req_failed: { values: { rate: 0.2 } },
    });
    const result = evaluateLoadGate({
      summary: failing,
      thresholds,
      priorRuns: 3,
    });
    expect(result.status).toBe('FAIL');
    expect(result.blocking).toBe(true);
    expect(result.errors.join(' ')).toContain('error rate');
  });

  it('marks run INVALID and non-gating when dropped_iterations > 0', () => {
    const dropped = summary({
      dropped_iterations: { values: { count: 7 } },
    });
    const result = evaluateLoadGate({
      summary: dropped,
      thresholds,
      priorRuns: 10,
    });
    expect(result.status).toBe('INVALID');
    expect(result.blocking).toBe(false);
    expect(result.successfulRuns).toBe(10);
    expect(result.errors.join(' ')).toContain('INVÁLIDA');
  });

  it('fails on unexpected 429 from own counter', () => {
    const result = evaluateLoadGate({
      summary: summary({ http_429: { values: { count: 3 } } }),
      thresholds,
      priorRuns: 4,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('429');
  });

  it('stays warn-only when PRD/NFR thresholds are absent', () => {
    const result = evaluateLoadGate({
      summary: summary({ http_req_duration: { values: { 'p(95)': 9999 } } }),
      thresholds: {},
      priorRuns: 10,
    });
    expect(result.warnOnly).toBe(true);
    expect(result.blocking).toBe(false);
    expect(result.status).toBe('WARN-ONLY');
  });

  it('fails closed when summary is missing or invalid', () => {
    const result = evaluateLoadGate({
      summary: null,
      thresholds,
      priorRuns: 10,
    });
    expect(result.status).toBe('FAIL');
    expect(result.blocking).toBe(true);
  });

  it('extracts metrics and builds baseline.json', () => {
    const metrics = extractMetrics(summary());
    expect(metrics).toMatchObject({
      p95Ms: 220,
      httpReqFailedRate: 0.01,
      droppedIterations: 0,
      http429: 0,
      requests: 1200,
      rate: 20,
    });
    const verdict = evaluateLoadGate({
      summary: summary(),
      thresholds,
      priorRuns: 1,
    });
    const baseline = buildBaseline({
      verdict,
      commit: 'abc123',
      generatedAt: '2026-01-15T12:00:00.000Z',
    });
    expect(baseline).toMatchObject({
      version: 1,
      kind: 'stage8-performance-baseline',
      commit: 'abc123',
      status: 'PASS',
      successfulRuns: 2,
    });
    expect(baseline.metrics.p95Ms).toBe(220);
  });

  it('CLI writes verdict + baseline and exit code follows blocking', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'load-gate-'));
    const summaryPath = path.join(dir, 'summary.json');
    const verdictPath = path.join(dir, 'load-verdict.json');
    const baselinePath = path.join(dir, 'baseline.json');
    fs.writeFileSync(summaryPath, JSON.stringify(summary()));

    execFileSync(
      process.execPath,
      [
        CLI,
        '--summary',
        summaryPath,
        '--out-verdict',
        verdictPath,
        '--out-baseline',
        baselinePath,
        '--p95-ms',
        '500',
        '--error-rate',
        '0.05',
        '--prior-runs',
        '0',
      ],
      { stdio: 'pipe' }
    );
    const verdict = JSON.parse(fs.readFileSync(verdictPath, 'utf8'));
    expect(verdict.status).toBe('PASS');
    expect(fs.existsSync(baselinePath)).toBe(true);

    fs.writeFileSync(
      summaryPath,
      JSON.stringify(summary({ http_req_failed: { values: { rate: 0.9 } } }))
    );
    let failed = false;
    try {
      execFileSync(
        process.execPath,
        [
          CLI,
          '--summary',
          summaryPath,
          '--out-verdict',
          verdictPath,
          '--out-baseline',
          baselinePath,
          '--p95-ms',
          '500',
          '--error-rate',
          '0.05',
          '--prior-runs',
          '3',
        ],
        { stdio: 'pipe' }
      );
    } catch {
      failed = true;
    }
    expect(failed).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('load gate workflow wiring', () => {
  const smoke = deploy.jobs['performance-perf-smoke'];
  const gate = deploy.jobs['performance-load-test-gate'];

  it('runs perf smoke before the load gate and gates on smoke success', () => {
    expect(smoke).toBeTruthy();
    expect(gate).toBeTruthy();
    expect(smoke.needs).toContain('stage7-complete');
    expect(gate.needs).toContain('performance-perf-smoke');
    expect(gate.if).toContain(
      "needs.performance-perf-smoke.result == 'success'"
    );
    expect(smoke.if).toContain("needs.stage7-complete.result == 'success'");
    expect(gate.strategy?.matrix).toBeUndefined();
  });

  it('uses mise k6 locked (not archived k6-action), warns diagnostic exit code', () => {
    const text = JSON.stringify({ smoke, gate });
    expect(text).toContain('mise install --locked');
    expect(text).toContain('aqua:grafana/k6@2.4.0');
    expect(text).toContain('k6 run e2e/performance/perf-smoke.js');
    expect(text).toContain('k6 run e2e/performance/load-test.js');
    expect(text).not.toContain('grafana/k6-action');
    expect(text).toContain('k6 exit code (diagnóstico)');
    expect(text).toContain('summary.json ausente');
  });

  it('evaluates verdict and uploads summary + verdict + baseline artifacts', () => {
    const gateText = JSON.stringify(gate);
    expect(gateText).toContain('scripts/ci/load-gate-verdict.mjs');
    expect(gateText).toContain('--out-baseline');
    expect(gateText).toContain('baseline.json');
    expect(gateText).toContain('load-verdict.json');
    expect(gateText).toContain('evidence-performance-load-gate-');
    expect(JSON.stringify(smoke)).toContain('evidence-performance-perf-smoke-');
    // Upload runs always, so baseline.json is uploaded when the gate completes.
    const upload = gate.steps.find((step) =>
      String(step.with?.name ?? '').includes('evidence-performance-load-gate-')
    );
    expect(upload?.if).toBe('always()');
  });

  it('load gate is required by stage8-performance-complete and skips are not authorized', () => {
    const aggregator = deploy.jobs['stage8-performance-complete'];
    expect(aggregator.needs).toEqual(
      expect.arrayContaining([
        'performance-perf-smoke',
        'performance-load-test-gate',
        'performance-autoscaling-validation',
      ])
    );
    expect(
      evaluateStageAggregator({
        mode: 'stage8-performance',
        needs: { 'performance-load-test-gate': { result: 'skipped' } },
        prodHpaEnabled: 'false',
      })
    ).toEqual(['performance-load-test-gate: skipped']);
    expect(
      evaluateStageAggregator({
        mode: 'stage8-performance',
        needs: { 'performance-perf-smoke': { result: 'failure' } },
        prodHpaEnabled: 'false',
      })
    ).toEqual(['performance-perf-smoke: failure']);
  });

  it('passes thresholds from PRD/NFR variables to load-test and verdict', () => {
    const gateText = JSON.stringify(gate);
    expect(gateText).toContain('LOAD_TEST_P95_MS');
    expect(gateText).toContain('LOAD_TEST_ERROR_RATE');
    expect(gateText).toContain('LOAD_TEST_DURATION_SECONDS');
    expect(gateText).toContain('LOAD_GATE_PRIOR_RUNS');
  });
});
