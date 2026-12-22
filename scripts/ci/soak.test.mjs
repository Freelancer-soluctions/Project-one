import crypto from 'node:crypto';
import fs, { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MEMORY_DRIFT_PCT,
  SOAK_MAX_DURATION_SECONDS,
  buildRunRecord,
  deriveVersionLine,
  evaluateSoak,
  sha256File,
} from './soak-verdict.mjs';
import {
  collectSoakObservations,
  sumKubectlTopMemoryMiB,
} from './soak-observe.mjs';

const CLI = fileURLToPath(new URL('./soak-verdict.mjs', import.meta.url));
const soakWorkflow = parse(
  readFileSync(
    new URL('../../.github/workflows/stage8-soak.yml', import.meta.url),
    'utf8'
  )
);
const soakScript = readFileSync(
  new URL('../../e2e/performance/soak-test.js', import.meta.url),
  'utf8'
);
const deployRaw = readFileSync(
  new URL('../../.github/workflows/deploy.yml', import.meta.url),
  'utf8'
);

const T0 = Date.parse('2026-01-15T12:00:00.000Z');
function at(seconds) {
  return new Date(T0 + seconds * 1000).toISOString();
}

function series({
  warmupMemory = 500,
  postMemory = [500, 505],
  count = 12,
  step = 300,
  p95 = 100,
} = {}) {
  const samples = [];
  for (let i = 0; i < count; i += 1) {
    const seconds = i * step;
    const post = seconds >= 600;
    samples.push({
      at: at(seconds),
      workingSetMiB: post
        ? Array.isArray(postMemory)
          ? postMemory[Math.min(postMemory.length - 1, Math.floor((i - 2) / 3))]
          : postMemory
        : warmupMemory,
      p95Ms: p95,
    });
  }
  return { version: 1, kind: 'stage8-soak-observations', samples };
}

function summary(overrides = {}, scenario = {}) {
  return {
    version: 1,
    kind: 'stage8-soak-summary',
    scenario: {
      rate: 10,
      durationSeconds: 7200,
      preAllocatedVUs: 20,
      maxVUs: 50,
      ...scenario,
    },
    registry: { versionLine: '1.0' },
    metrics: {
      http_req_duration: { values: { 'p(95)': 120 } },
      http_req_failed: { values: { rate: 0.01 } },
      dropped_iterations: { values: { count: 0 } },
      ...overrides,
    },
  };
}

const thresholds = {
  warmupSeconds: 600,
  windowSeconds: 600,
  memoryDriftPct: 20,
  p95DriftPct: 20,
  errorDriftAbs: 0.01,
  p95Ms: 500,
  errorRate: 0.05,
};

describe('soak script and workflow contract', () => {
  it('k6 soak uses sustained constant-arrival-rate and enforces <= 6 h cap', () => {
    expect(soakScript).toContain("executor: 'constant-arrival-rate'");
    expect(soakScript).toContain('SOAK_MAX_DURATION_SECONDS = 6 * 60 * 60');
    expect(soakScript).toContain('excede 6h');
    expect(soakScript).toContain('SOAK_DURATION_SECONDS');
    expect(soakScript).toContain('STAGING_URL es obligatorio');
    expect(soakScript).toContain('SOAK_PATH es obligatorio');
    expect(soakScript).toContain('export function handleSummary');
    expect(soakScript).toContain(
      "__ENV.SOAK_SUMMARY_PATH || 'soak-summary.json'"
    );
    expect(soakScript).toContain('stage8-soak-summary');
  });

  it('workflow runs weekly via cron or workflow_dispatch and has <= 6 h timeout', () => {
    const on = soakWorkflow.on;
    expect(on.schedule?.[0]?.cron).toBe('0 3 * * 0');
    expect(on.workflow_dispatch).toBeTruthy();
    const job = soakWorkflow.jobs['performance-soak'];
    expect(job).toBeTruthy();
    expect(job['timeout-minutes']).toBeLessThanOrEqual(360);
    expect(job.concurrency).toMatchObject({
      group: 'deploy-staging',
      'cancel-in-progress': false,
    });
    expect(JSON.stringify(job)).toContain('21600');
    expect(JSON.stringify(job)).toContain('dividir o fallar');
  });

  it('workflow uses locked mise k6, observer, verdict and uploads evidence', () => {
    const job = soakWorkflow.jobs['performance-soak'];
    const text = JSON.stringify(job);
    expect(text).toContain('mise install --locked');
    expect(text).toContain('aqua:grafana/k6@2.4.0');
    expect(text).not.toContain('grafana/k6-action');
    expect(text).toContain('e2e/performance/soak-test.js');
    expect(text).toContain('scripts/ci/soak-observe.mjs');
    expect(text).toContain('scripts/ci/soak-verdict.mjs');
    expect(text).toContain('perf-run-record.json');
    expect(text).toContain('evidence-performance-soak-');
    expect(text).toContain('retention-days":90');
    const upload = job.steps.find((step) =>
      String(step.with?.name ?? '').includes('evidence-performance-soak-')
    );
    expect(upload?.if).toBe('always()');
  });

  it('soak workflow registers with stage8-performance aggregator and does not add schedule to deploy.yml', () => {
    const agg = soakWorkflow.jobs['performance-soak-aggregate'];
    expect(agg.needs).toEqual(['performance-soak']);
    const text = JSON.stringify(agg);
    expect(text).toContain(
      'scripts/ci/stage-aggregator-verdict.mjs stage8-performance'
    );
    expect(deployRaw).not.toContain('schedule:');
  });
});

describe('soak observer', () => {
  it('sums working-set MiB from kubectl top output with optional pod prefix', () => {
    const top = `NAME         CPU(cores)   MEMORY(bytes)\napi-1        5m           128Mi\napi-2        7m           256Mi\nworker-0     2m           512Mi\n`;
    expect(sumKubectlTopMemoryMiB(top, 'api-')).toEqual({
      workingSetMiB: 384,
      pods: 2,
    });
    expect(sumKubectlTopMemoryMiB(top)).toEqual({
      workingSetMiB: 896,
      pods: 3,
    });
  });

  it('collects samples with injected memory and p95 readers', async () => {
    let time = T0;
    const now = () => time;
    const sleep = async (ms) => {
      time += ms;
    };
    const { samples } = await collectSoakObservations({
      readMemory: async () => ({ workingSetMiB: 512 }),
      readP95: async () => 120,
      now,
      sleep,
      durationSeconds: 120,
      pollIntervalSeconds: 60,
    });
    expect(samples).toHaveLength(3);
    expect(samples[0]).toMatchObject({ workingSetMiB: 512, p95Ms: 120 });
  });
});

describe('soak gate: memory working set after warmup + p95/error drift', () => {
  it('passes when memory is stable after warmup and p95/error are within thresholds', () => {
    const result = evaluateSoak({
      summary: summary(),
      observations: series({ postMemory: [500, 505] }),
      thresholds,
    });
    expect(result.status).toBe('PASS');
    expect(result.errors).toEqual([]);
    expect(result.memory.driftPct).toBeLessThan(DEFAULT_MEMORY_DRIFT_PCT);
    expect(result.memory.samples).toBeGreaterThanOrEqual(2);
  });

  it('ignores warmup memory spikes and only evaluates after warmup', () => {
    const result = evaluateSoak({
      summary: summary(),
      observations: series({ warmupMemory: 9000, postMemory: [500, 510] }),
      thresholds,
    });
    expect(result.memory.baselineMiB).toBeLessThan(600);
    expect(result.status).toBe('PASS');
  });

  it('fails when working set drifts beyond threshold after warmup', () => {
    const result = evaluateSoak({
      summary: summary(),
      observations: series({ postMemory: [500, 800] }),
      thresholds: { ...thresholds, warmupSeconds: 600 },
    });
    expect(result.status).toBe('FAIL');
    expect(result.memory.driftPct).toBeGreaterThan(20);
    expect(result.errors.join(' ')).toContain('memoria');
  });

  it('fails when p95 drifts beyond threshold (observations)', () => {
    const observations = series({ postMemory: [500, 505] });
    const last = observations.samples[observations.samples.length - 1];
    const prev = observations.samples[observations.samples.length - 2];
    last.p95Ms = 300;
    prev.p95Ms = 300;
    const result = evaluateSoak({
      summary: summary(),
      observations,
      thresholds,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('p95');
  });

  it('compares p95/error against baseline when provided', () => {
    const baseline = {
      metrics: { p95Ms: 100, httpReqFailedRate: 0.01 },
    };
    const observationsWithoutP95 = series();
    for (const sample of observationsWithoutP95.samples) {
      sample.p95Ms = null;
    }
    const drift = evaluateSoak({
      summary: summary({
        http_req_duration: { values: { 'p(95)': 250 } },
        http_req_failed: { values: { rate: 0.02 } },
      }),
      observations: observationsWithoutP95,
      baseline,
      thresholds: { ...thresholds, p95Ms: null, errorRate: null },
    });
    expect(drift.status).toBe('FAIL');
    expect(drift.p95.driftPct).toBe(150);
    expect(drift.error.driftAbs).toBe(0.01);

    const errorDrift = evaluateSoak({
      summary: summary({
        http_req_duration: { values: { 'p(95)': 105 } },
        http_req_failed: { values: { rate: 0.05 } },
      }),
      observations: observationsWithoutP95,
      baseline,
      thresholds: { ...thresholds, p95Ms: null, errorRate: null },
    });
    expect(errorDrift.status).toBe('FAIL');
    expect(errorDrift.errors.join(' ')).toContain('error rate');
  });

  it('fails closed without summary, observations or post-warmup samples', () => {
    expect(
      evaluateSoak({ summary: null, observations: series(), thresholds }).status
    ).toBe('FAIL');
    expect(
      evaluateSoak({ summary: summary(), observations: null, thresholds })
        .status
    ).toBe('FAIL');
    const onlyWarmup = {
      samples: [
        { at: at(0), workingSetMiB: 500, p95Ms: 100 },
        { at: at(300), workingSetMiB: 500, p95Ms: 100 },
      ],
    };
    const result = evaluateSoak({
      summary: summary(),
      observations: onlyWarmup,
      thresholds,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('post-calentamiento');
  });

  it('fails when duration exceeds 6 h per job', () => {
    const result = evaluateSoak({
      summary: summary({}, { durationSeconds: 25200 }),
      observations: series(),
      thresholds,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('6h');
  });

  it('fails when dropped_iterations > 0', () => {
    const result = evaluateSoak({
      summary: summary({ dropped_iterations: { values: { count: 4 } } }),
      observations: series(),
      thresholds,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('dropped_iterations');
  });
});

describe('run record for Stage 9 (recent soak same version line)', () => {
  it('derives version line major.minor', () => {
    expect(deriveVersionLine('1.0.0')).toBe('1.0');
    expect(deriveVersionLine('12.34.5-beta.1')).toBe('12.34');
    expect(deriveVersionLine('')).toBe('unknown');
  });

  it('builds perf-run-record.json with hashes, type soak and date/version line', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soak-record-'));
    const f1 = path.join(dir, 'soak-summary.json');
    const f2 = path.join(dir, 'soak-observations.json');
    fs.writeFileSync(f1, '{"a":1}');
    fs.writeFileSync(f2, '{"b":2}');
    const expectedHash = crypto
      .createHash('sha256')
      .update(fs.readFileSync(f1))
      .digest('hex');
    expect(sha256File(f1)).toBe(expectedHash);
    const record = buildRunRecord({
      verdict: { status: 'PASS' },
      files: [f1, f2],
      baselinePath: f1,
      commit: 'abc123',
      digest: 'sha256:abc',
      versionLine: '1.0',
      runner: 'gha-runner',
      date: '2026-01-15T12:00:00.000Z',
    });
    expect(record).toMatchObject({
      kind: 'perf-run-record',
      type: 'soak',
      commit: 'abc123',
      digest: 'sha256:abc',
      versionLine: '1.0',
      environment: 'staging',
      runner: 'gha-runner',
      date: '2026-01-15T12:00:00.000Z',
      verdict: 'PASS',
    });
    expect(record.files['soak-summary.json']).toBe(expectedHash);
    expect(record.baselineSha256).toBe(expectedHash);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('CLI writes verdict + run record; exit 1 on FAIL and 0 on PASS', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soak-cli-'));
    const summaryPath = path.join(dir, 'soak-summary.json');
    const obsPath = path.join(dir, 'soak-observations.json');
    const outPath = path.join(dir, 'soak-verdict.json');
    const recordPath = path.join(dir, 'perf-run-record.json');
    fs.writeFileSync(summaryPath, JSON.stringify(summary()));
    fs.writeFileSync(
      obsPath,
      JSON.stringify(series({ postMemory: [500, 505] }))
    );

    execFileSync(
      process.execPath,
      [
        CLI,
        '--summary',
        summaryPath,
        '--observations',
        obsPath,
        '--out',
        outPath,
        '--run-record',
        recordPath,
        '--warmup-seconds',
        '600',
        '--memory-drift-pct',
        '20',
        '--p95-drift-pct',
        '20',
        '--error-drift-abs',
        '0.01',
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
    expect(verdict.status).toBe('PASS');
    const record = JSON.parse(fs.readFileSync(recordPath, 'utf8'));
    expect(record).toMatchObject({
      type: 'soak',
      versionLine: '1.0',
      commit: 'abc123',
      verdict: 'PASS',
    });
    expect(record.files['soak-verdict.json']).toBe(sha256File(outPath));

    fs.writeFileSync(
      obsPath,
      JSON.stringify(series({ postMemory: [500, 900] }))
    );
    let failed = false;
    try {
      execFileSync(
        process.execPath,
        [
          CLI,
          '--summary',
          summaryPath,
          '--observations',
          obsPath,
          '--out',
          outPath,
          '--memory-drift-pct',
          '20',
          '--p95-ms',
          '500',
          '--error-rate',
          '0.05',
        ],
        { stdio: 'pipe' }
      );
    } catch {
      failed = true;
    }
    expect(failed).toBe(true);
    expect(SOAK_MAX_DURATION_SECONDS).toBe(21600);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
