import crypto from 'node:crypto';
import fs, { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  PERF_VERDICT_KIND,
  SECTION_STATUSES,
  SECTIONS,
  buildPerfRunRecord,
  evaluatePerfVerdict,
} from './perf-verdict.mjs';

const CLI = fileURLToPath(new URL('./perf-verdict.mjs', import.meta.url));
const ROOT = path.resolve(path.dirname(CLI), '../..');
const thresholds = { p95Ms: 500, errorRate: 0.05 };

function loadSummary(overrides = {}) {
  const metrics = {
    http_req_duration: { values: { 'p(95)': 220 } },
    http_req_failed: { values: { rate: 0.01 } },
    dropped_iterations: { values: { count: 0 } },
    http_429: { values: { count: 0 } },
    rate_limit_expected_429: { values: { count: 0 } },
    rate_limit_unexpected_429: { values: { count: 0 } },
    rate_limit_unexpected_503: { values: { count: 0 } },
    http_reqs: { values: { count: 1200, rate: 20 } },
    ...overrides,
  };
  return { version: 1, kind: 'stage8-load-summary', metrics };
}

function spikeSummary({
  baseP95 = 100,
  recoveryP95 = 105,
  baseError = 0.01,
  recoveryError = 0.0105,
  dropped = 0,
} = {}) {
  return {
    version: 1,
    kind: 'stage8-spike-summary',
    scenario: { baseSeconds: 120, burstSeconds: 60, recoverySeconds: 240 },
    bandPct: 10,
    phases: {
      base: { p95Ms: baseP95, errorRate: baseError, requests: 1200 },
      burst: { p95Ms: 350, errorRate: 0.02, requests: 3000 },
      recovery: {
        p95Ms: recoveryP95,
        errorRate: recoveryError,
        requests: 2400,
      },
    },
    metrics: { dropped_iterations: { values: { count: dropped } } },
  };
}

const lighthousePass = {
  kind: 'stage8-lighthouse-verdict',
  status: 'PASS',
  errors: [],
};
const autoscalingPass = {
  kind: 'stage8-autoscaling-validation',
  status: 'PASS',
  errors: [],
};

function runCliResult(args) {
  try {
    return {
      status: 0,
      stdout: execFileSync(process.execPath, [CLI, ...args], {
        stdio: 'pipe',
        encoding: 'utf8',
      }),
      stderr: '',
    };
  } catch (error) {
    return {
      status: error.status,
      stdout: error.stdout ?? '',
      stderr: error.stderr ?? '',
    };
  }
}

describe('perf-verdict sections and statuses', () => {
  it('reports PASS for every section when all pass their thresholds', () => {
    const result = evaluatePerfVerdict({
      summary: loadSummary(),
      thresholds,
      spikeSummary: spikeSummary(),
      lighthouseVerdict: lighthousePass,
      autoscalingVerdict: autoscalingPass,
      priorRuns: 3,
    });
    expect(result.status).toBe('PASS');
    expect(result.verdict).toBe('PASS');
    expect(result.blocking).toBe(false);
    expect(result.aborted).toBe(false);
    expect(Object.keys(result.sections)).toEqual(SECTIONS);
    for (const status of Object.values(result.sections).map((s) => s.status)) {
      expect(SECTION_STATUSES).toContain(status);
      expect(status).toBe('PASS');
    }
    expect(result.errors).toEqual([]);
  });

  it('uses baseline thresholds when none are given', () => {
    const baseline = { thresholds };
    const result = evaluatePerfVerdict({
      summary: loadSummary({
        http_req_duration: { values: { 'p(95)': 900 } },
      }),
      baseline,
      priorRuns: 3,
    });
    expect(result.sections.load.status).toBe('FAIL');
    expect(result.sections.load.thresholds).toEqual(thresholds);
    expect(result.baseline.used).toBe(true);
  });

  it('marks optional sections N/A when their inputs are absent', () => {
    const result = evaluatePerfVerdict({
      summary: loadSummary(),
      thresholds,
      priorRuns: 3,
    });
    expect(result.sections.spike.status).toBe('N/A');
    expect(result.sections.lighthouse.status).toBe('N/A');
    expect(result.sections.autoscaling.status).toBe('N/A');
    expect(result.status).toBe('PASS');
  });

  it('fails closed on missing summary or aborted run (even in warn-only)', () => {
    for (const summary of [null, {}, { kind: 'other' }]) {
      const result = evaluatePerfVerdict({
        summary,
        thresholds,
        priorRuns: 0,
        mode: 'warn-only',
      });
      expect(result.aborted).toBe(true);
      expect(result.status).toBe('FAIL');
      expect(result.blocking).toBe(true);
      expect(result.sections.load.status).toBe('FAIL');
      expect(result.sections.unexpected429.status).toBe('FAIL');
      expect(result.errors.join(' ')).toContain('ausente');
    }
  });

  it('treats dropped_iterations > 0 as FAIL (invalid run)', () => {
    const result = evaluatePerfVerdict({
      summary: loadSummary({
        dropped_iterations: { values: { count: 4 } },
      }),
      thresholds,
      priorRuns: 3,
    });
    expect(result.sections.load.status).toBe('FAIL');
    expect(result.status).toBe('FAIL');
    expect(result.blocking).toBe(true);
  });

  it('flags unexpected 429/503 and accepts clean 429 when rate-limit is inactive', () => {
    const clean = evaluatePerfVerdict({
      summary: loadSummary(),
      thresholds,
      priorRuns: 3,
    });
    expect(clean.sections.unexpected429.status).toBe('PASS');

    const own429 = evaluatePerfVerdict({
      summary: loadSummary({ http_429: { values: { count: 2 } } }),
      thresholds,
      priorRuns: 3,
    });
    expect(own429.sections.unexpected429.status).toBe('FAIL');
    expect(own429.sections.unexpected429.errors.join(' ')).toContain('429');

    const activeFail = evaluatePerfVerdict({
      summary: loadSummary({
        rate_limit_unexpected_429: { values: { count: 1 } },
      }),
      thresholds,
      priorRuns: 3,
      rateLimitActive: true,
    });
    expect(activeFail.sections.unexpected429.status).toBe('FAIL');
    expect(activeFail.status).toBe('FAIL');

    const activePass = evaluatePerfVerdict({
      summary: loadSummary({
        rate_limit_expected_429: { values: { count: 5 } },
      }),
      thresholds,
      priorRuns: 3,
      rateLimitActive: true,
    });
    expect(activePass.sections.unexpected429.status).toBe('PASS');
    expect(activePass.sections.unexpected429.expected429).toBe(5);
  });

  it('compares spike recovery against base ±10% post-run', () => {
    const within = evaluatePerfVerdict({
      summary: loadSummary(),
      thresholds,
      spikeSummary: spikeSummary(),
      priorRuns: 3,
    });
    expect(within.sections.spike.status).toBe('PASS');
    expect(within.sections.spike.bandPct).toBe(10);

    const outside = evaluatePerfVerdict({
      summary: loadSummary(),
      thresholds,
      spikeSummary: spikeSummary({ recoveryP95: 150 }),
      priorRuns: 3,
    });
    expect(outside.sections.spike.status).toBe('FAIL');
    expect(outside.sections.spike.errors.join(' ')).toContain('banda base');
    expect(outside.status).toBe('FAIL');
  });

  it('applies Lighthouse and autoscaling verdicts to their sections', () => {
    const lhFail = evaluatePerfVerdict({
      summary: loadSummary(),
      thresholds,
      lighthouseVerdict: {
        kind: 'stage8-lighthouse-verdict',
        status: 'FAIL',
        errors: ['LCP mediana 3200 ms > 2500 ms'],
      },
      priorRuns: 3,
    });
    expect(lhFail.sections.lighthouse.status).toBe('FAIL');
    expect(lhFail.status).toBe('FAIL');

    const lhWarn = evaluatePerfVerdict({
      summary: loadSummary(),
      thresholds,
      lighthouseVerdict: {
        kind: 'stage8-lighthouse-verdict',
        status: 'WARN-ONLY',
        errors: ['dispersión no medida'],
      },
      priorRuns: 3,
    });
    expect(lhWarn.sections.lighthouse.status).toBe('WARN-ONLY');
    expect(lhWarn.status).toBe('WARN-ONLY');
    expect(lhWarn.blocking).toBe(false);

    const asFail = evaluatePerfVerdict({
      summary: loadSummary(),
      thresholds,
      autoscalingVerdict: {
        kind: 'stage8-autoscaling-validation',
        status: 'FAIL',
        errors: ['HPA staging no es idéntico a producción'],
      },
      priorRuns: 3,
    });
    expect(asFail.sections.autoscaling.status).toBe('FAIL');
    expect(asFail.status).toBe('FAIL');
  });

  it('applies warn-only ratchet (≤3 runs) and explicit mode', () => {
    const failing = loadSummary({
      http_req_duration: { values: { 'p(95)': 900 } },
    });
    const autoYoung = evaluatePerfVerdict({
      summary: failing,
      thresholds,
      priorRuns: 2,
    });
    expect(autoYoung.sections.load.status).toBe('WARN-ONLY');
    expect(autoYoung.status).toBe('WARN-ONLY');
    expect(autoYoung.blocking).toBe(false);
    expect(autoYoung.warnOnly).toBe(true);

    const autoOld = evaluatePerfVerdict({
      summary: failing,
      thresholds,
      priorRuns: 3,
    });
    expect(autoOld.sections.load.status).toBe('FAIL');
    expect(autoOld.status).toBe('FAIL');
    expect(autoOld.blocking).toBe(true);

    const forcedWarn = evaluatePerfVerdict({
      summary: failing,
      thresholds,
      priorRuns: 10,
      mode: 'warn-only',
      spikeSummary: spikeSummary({ recoveryP95: 150 }),
    });
    expect(forcedWarn.sections.load.status).toBe('WARN-ONLY');
    expect(forcedWarn.sections.spike.status).toBe('WARN-ONLY');
    expect(forcedWarn.blocking).toBe(false);

    const forcedBlocking = evaluatePerfVerdict({
      summary: failing,
      thresholds,
      priorRuns: 0,
      mode: 'blocking',
    });
    expect(forcedBlocking.sections.load.status).toBe('FAIL');
    expect(forcedBlocking.blocking).toBe(true);
  });
});

describe('perf-run-record and CLI', () => {
  it('builds the run record with required fields and file hashes', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perf-record-'));
    const summaryPath = path.join(dir, 'summary.json');
    const baselinePath = path.join(dir, 'baseline.json');
    fs.writeFileSync(summaryPath, JSON.stringify(loadSummary()));
    fs.writeFileSync(baselinePath, JSON.stringify({ version: 1, thresholds }));
    const verdict = evaluatePerfVerdict({
      summary: loadSummary(),
      thresholds,
      priorRuns: 3,
      k6CpuPct: 42,
    });
    const record = buildPerfRunRecord({
      type: 'soak',
      verdict,
      files: [summaryPath],
      baselinePath,
      commit: 'abc123',
      digest: 'sha256:deadbeef',
      versionLine: '1.2',
      environment: 'staging',
      runner: 'runner-1',
      date: '2026-12-18T00:00:00.000Z',
      cpu: verdict.cpu,
    });

    expect(record.kind).toBe('perf-run-record');
    expect(record.type).toBe('soak');
    expect(record.digest).toBe('sha256:deadbeef');
    expect(record.commit).toBe('abc123');
    expect(record.versionLine).toBe('1.2');
    expect(record.environment).toBe('staging');
    expect(record.runner).toBe('runner-1');
    expect(record.date).toBe('2026-12-18T00:00:00.000Z');
    expect(record.verdict).toBe('PASS');
    expect(record.files['summary.json']).toBe(
      crypto
        .createHash('sha256')
        .update(readFileSync(summaryPath))
        .digest('hex')
    );
    expect(record.baselineSha256).toBe(
      crypto
        .createHash('sha256')
        .update(readFileSync(baselinePath))
        .digest('hex')
    );
    expect(record.cpu).toEqual({ generatorCpuPct: 42, droppedIterations: 0 });
    expect(record.perfVerdict.verdict).toBe('PASS');
  });

  it('CLI writes perf-verdict.json and perf-run-record.json and exits 0 on PASS', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perf-cli-'));
    const summaryPath = path.join(dir, 'summary.json');
    const spikePath = path.join(dir, 'spike-summary.json');
    const outPath = path.join(dir, 'perf-verdict.json');
    const recordPath = path.join(dir, 'perf-run-record.json');
    fs.writeFileSync(summaryPath, JSON.stringify(loadSummary()));
    fs.writeFileSync(spikePath, JSON.stringify(spikeSummary()));

    const result = runCliResult([
      '--summary',
      summaryPath,
      '--thresholds',
      JSON.stringify(thresholds),
      '--spike-summary',
      spikePath,
      '--prior-runs',
      '3',
      '--k6-cpu-pct',
      '37',
      '--out',
      outPath,
      '--run-record',
      recordPath,
      '--type',
      'load',
      '--digest',
      'sha256:abc',
      '--commit',
      'c0ffee',
      '--version-line',
      '1.4',
      '--environment',
      'staging',
      '--runner',
      'ubuntu-24.04',
      '--date',
      '2026-12-18T00:00:00.000Z',
    ]);
    expect(result.status).toBe(0);
    const report = JSON.parse(readFileSync(outPath, 'utf8'));
    expect(report.kind).toBe(PERF_VERDICT_KIND);
    expect(report.status).toBe('PASS');
    expect(report.sections.load.status).toBe('PASS');
    expect(report.sections.spike.status).toBe('PASS');
    expect(report.cpu).toEqual({ k6CpuPct: 37, droppedIterations: 0 });

    const record = JSON.parse(readFileSync(recordPath, 'utf8'));
    expect(record.kind).toBe('perf-run-record');
    expect(record.type).toBe('load');
    expect(record.digest).toBe('sha256:abc');
    expect(record.commit).toBe('c0ffee');
    expect(record.versionLine).toBe('1.4');
    expect(record.verdict).toBe('PASS');
    expect(record.baselineSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(record.files['summary.json']).toMatch(/^[0-9a-f]{64}$/);
    expect(record.files['perf-verdict.json']).toMatch(/^[0-9a-f]{64}$/);
    expect(record.cpu).toEqual({ generatorCpuPct: 37, droppedIterations: 0 });
  });

  it('CLI exits 1 fail-closed when summary is missing', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perf-cli-missing-'));
    const outPath = path.join(dir, 'perf-verdict.json');
    const result = runCliResult([
      '--summary',
      path.join(dir, 'does-not-exist.json'),
      '--out',
      outPath,
    ]);
    expect(result.status).toBe(1);
    const report = JSON.parse(readFileSync(outPath, 'utf8'));
    expect(report.status).toBe('FAIL');
    expect(report.aborted).toBe(true);
  });

  it('CLI exits 1 when a blocking threshold fails with ≥3 prior runs', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perf-cli-fail-'));
    const summaryPath = path.join(dir, 'summary.json');
    const outPath = path.join(dir, 'perf-verdict.json');
    fs.writeFileSync(
      summaryPath,
      JSON.stringify(
        loadSummary({ http_req_duration: { values: { 'p(95)': 900 } } })
      )
    );
    const result = runCliResult([
      '--summary',
      summaryPath,
      '--thresholds',
      JSON.stringify(thresholds),
      '--prior-runs',
      '3',
      '--out',
      outPath,
    ]);
    expect(result.status).toBe(1);
    const report = JSON.parse(readFileSync(outPath, 'utf8'));
    expect(report.status).toBe('FAIL');
    expect(report.sections.load.status).toBe('FAIL');
  });
});

describe('baseline.json, CODEOWNERS and k6-action migration', () => {
  it('versions baseline.json with thresholds and kind', () => {
    const baseline = JSON.parse(
      readFileSync(path.join(ROOT, 'e2e/performance/baseline.json'), 'utf8')
    );
    expect(baseline.kind).toBe('stage8-performance-baseline');
    expect(baseline.version).toBe(1);
    expect(baseline.thresholds).toEqual(thresholds);
    expect(baseline.metrics).toBeTruthy();
  });

  it('protects baseline.json in CODEOWNERS at the end (last-match-wins)', () => {
    const text = readFileSync(path.join(ROOT, '.github/CODEOWNERS'), 'utf8');
    const lines = text.trimEnd().split('\n');
    const last = lines[lines.length - 1];
    expect(last).toContain('/e2e/performance/baseline.json');
    expect(last).toContain('@Freelancer-soluctions/devops-team');
    expect(text.indexOf('/e2e/performance/baseline.json')).toBeGreaterThan(
      text.indexOf('/tsconfig.base.json')
    );
  });

  it('uses locked mise k6 and no archived grafana/k6-action', () => {
    for (const file of [
      '.github/workflows/deploy.yml',
      '.github/workflows/stage8-soak.yml',
      '.github/workflows/stage8-stress.yml',
    ]) {
      const text = readFileSync(path.join(ROOT, file), 'utf8');
      expect(text).not.toContain('grafana/k6-action');
      expect(text).toContain('aqua:grafana/k6@2.4.0');
    }
    const doc = readFileSync(
      path.join(ROOT, 'docs/ci-cd/ci-cd-pipeline-empresarial.md'),
      'utf8'
    );
    expect(doc).not.toContain('grafana/k6-action@');
    expect(doc).toContain('aqua:grafana/k6@2.4.0');
  });

  it('keeps spike phases tagged (base/burst/recovery) and ±10% band', () => {
    const spikeScript = readFileSync(
      path.join(ROOT, 'e2e/performance/spike-test.js'),
      'utf8'
    );
    const spikeVerdict = readFileSync(
      path.join(ROOT, 'scripts/ci/spike-verdict.mjs'),
      'utf8'
    );
    expect(spikeScript).toContain('SPIKE_PHASES');
    expect(spikeScript).toMatch(/base:\s*\{/);
    expect(spikeScript).toMatch(/burst:\s*\{/);
    expect(spikeScript).toMatch(/recovery:\s*\{/);
    expect(spikeScript).toContain('tags: { phase }');
    expect(spikeVerdict).toContain('DEFAULT_BAND_PCT = 10');
  });
});
