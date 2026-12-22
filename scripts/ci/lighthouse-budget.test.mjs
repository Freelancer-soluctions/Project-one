import fs, { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DISPERSION_MAX,
  DEFAULT_THRESHOLDS,
  evaluateLighthouse,
  extractLighthouseMetrics,
  median,
  readRunsFromDir,
} from './lighthouse-verdict.mjs';
import { evaluateStageAggregator } from './stage-aggregator-verdict.mjs';

const CLI = fileURLToPath(new URL('./lighthouse-verdict.mjs', import.meta.url));
const deploy = parse(
  readFileSync(
    new URL('../../.github/workflows/deploy.yml', import.meta.url),
    'utf8'
  )
);
const lhciConfig = JSON.parse(
  readFileSync(
    new URL('../../apps/client/.lighthouserc.stage8.json', import.meta.url),
    'utf8'
  )
);

const run = (lcpMs, tbtMs, totalBytes) => ({ lcpMs, tbtMs, totalBytes });
const stableGood = [
  run(2000, 500, 300000),
  run(2050, 520, 305000),
  run(2100, 540, 310000),
];
const stableBad = [
  run(3000, 500, 300000),
  run(3050, 520, 305000),
  run(3100, 540, 310000),
];
describe('Lighthouse CI config (.lighthouserc.stage8.json)', () => {
  it('asserts per metric with median of 3-5 runs and filesystem upload', () => {
    const { collect, assert, upload } = lhciConfig.ci;
    expect(assert.aggregationMethod).toBe('median-run');
    expect(collect.numberOfRuns).toBeGreaterThanOrEqual(3);
    expect(collect.numberOfRuns).toBeLessThanOrEqual(5);
    expect(upload.target).toBe('filesystem');
    expect(upload.outputDir).toContain('e2e/performance-reports/lighthouse');
    expect(Object.keys(assert.assertions).sort()).toEqual([
      'largest-contentful-paint',
      'total-blocking-time',
      'total-byte-weight',
    ]);
  });

  it('does not gate scores and disables the accessibility category (axe covers a11y)', () => {
    const { collect, assert } = lhciConfig.ci;
    const assertionKeys = Object.keys(assert.assertions);
    expect(assertionKeys.some((key) => key.startsWith('categories.'))).toBe(
      false
    );
    const only = collect.settings.onlyCategories ?? [];
    expect(only).not.toContain('accessibility');
    expect(only).toContain('performance');
    expect(collect.settings.skipAudits ?? []).toContain('accessibility');
    // Assertions en `warn` en la config: el veredicto decide blocking.
    for (const key of assertionKeys) {
      expect(assert.assertions[key][0]).toBe('warn');
    }
  });
});

describe('Lighthouse verdict (median, dispersion, warn until measured)', () => {
  it('uses default thresholds and dispersion max 0.10', () => {
    expect(DEFAULT_THRESHOLDS).toEqual({
      lcpMs: 2500,
      tbtMs: 1000,
      maxBytes: 400000,
    });
    expect(DEFAULT_DISPERSION_MAX).toBe(0.1);
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });

  it('passes when medians are within thresholds', () => {
    const result = evaluateLighthouse({ runs: stableGood });
    expect(result.status).toBe('PASS');
    expect(result.blocking).toBe(false);
    expect(result.medians).toEqual({
      lcpMs: 2050,
      tbtMs: 520,
      totalBytes: 305000,
    });
    expect(result.errors).toEqual([]);
  });

  it('is WARN-ONLY when thresholds fail and dispersion is not measured (unstable runs)', () => {
    const unstableFail = [
      run(5000, 500, 300000),
      run(6000, 520, 305000),
      run(9000, 540, 310000),
    ];
    const result = evaluateLighthouse({ runs: unstableFail });
    expect(result.dispersionMeasured).toBe(false);
    expect(result.warnOnly).toBe(true);
    expect(result.blocking).toBe(false);
    expect(result.status).toBe('WARN-ONLY');
    expect(result.errors.join(' ')).toContain('LCP');
  });

  it('blocks (FAIL) when dispersion is measured (stable 3-5 runs) and thresholds fail', () => {
    const result = evaluateLighthouse({ runs: stableBad });
    expect(result.dispersionMeasured).toBe(true);
    expect(result.blocking).toBe(true);
    expect(result.status).toBe('FAIL');
  });

  it('respects explicit dispersionMeasured override', () => {
    const result = evaluateLighthouse({
      runs: [
        run(5000, 500, 300000),
        run(6000, 520, 305000),
        run(9000, 540, 310000),
      ],
      dispersionMeasured: true,
    });
    expect(result.blocking).toBe(true);
    expect(result.status).toBe('FAIL');
  });

  it('fails closed with 0 runs and warns with wrong run count', () => {
    const none = evaluateLighthouse({ runs: [] });
    expect(none.status).toBe('FAIL');
    expect(none.blocking).toBe(true);
    const two = evaluateLighthouse({ runs: stableGood.slice(0, 2) });
    expect(two.warnOnly).toBe(true);
    expect(two.errors.join(' ')).toContain('3');
  });

  it('extracts metrics from LHR audits and reads a filesystem upload dir', () => {
    const lhr = {
      audits: {
        'largest-contentful-paint': { numericValue: 2000 },
        'total-blocking-time': { numericValue: 500 },
        'total-byte-weight': { numericValue: 300000 },
      },
    };
    expect(extractLighthouseMetrics(lhr)).toEqual(run(2000, 500, 300000));

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lhci-'));
    stableGood.forEach((metrics, index) => {
      fs.writeFileSync(
        path.join(dir, `lhr-${index}.json`),
        JSON.stringify({
          audits: {
            'largest-contentful-paint': { numericValue: metrics.lcpMs },
            'total-blocking-time': { numericValue: metrics.tbtMs },
            'total-byte-weight': { numericValue: metrics.totalBytes },
          },
        })
      );
    });
    fs.writeFileSync(
      path.join(dir, 'manifest.json'),
      JSON.stringify(
        stableGood.map((_, index) => ({
          url: 'http://localhost/index.html',
          jsonPath: `lhr-${index}.json`,
        }))
      )
    );
    expect(readRunsFromDir(dir)).toHaveLength(3);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('CLI writes verdict and exit code follows blocking', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-verdict-'));
    const out = path.join(dir, 'verdict.json');
    const writeRuns = (runs) => {
      fs.rmSync(path.join(dir, 'lighthouse'), { recursive: true, force: true });
      fs.mkdirSync(path.join(dir, 'lighthouse'), { recursive: true });
      runs.forEach((metrics, index) => {
        fs.writeFileSync(
          path.join(dir, 'lighthouse', `lhr-${index}.json`),
          JSON.stringify({
            audits: {
              'largest-contentful-paint': { numericValue: metrics.lcpMs },
              'total-blocking-time': { numericValue: metrics.tbtMs },
              'total-byte-weight': { numericValue: metrics.totalBytes },
            },
          })
        );
      });
    };

    writeRuns(stableGood);
    execFileSync(
      process.execPath,
      [CLI, '--runs-dir', path.join(dir, 'lighthouse'), '--out', out],
      { stdio: 'pipe' }
    );
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).status).toBe('PASS');

    writeRuns(stableBad);
    let failed = false;
    try {
      execFileSync(
        process.execPath,
        [CLI, '--runs-dir', path.join(dir, 'lighthouse'), '--out', out],
        { stdio: 'pipe' }
      );
    } catch {
      failed = true;
    }
    expect(failed).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('Lighthouse workflow wiring and aggregator', () => {
  const jobName = 'performance-lighthouse-budget';
  const job = deploy.jobs[jobName];

  it('is conditional on frontend and runs as a single job after stage7-complete', () => {
    expect(job).toBeTruthy();
    expect(job.needs).toContain('stage7-complete');
    expect(String(job.if)).toContain('FRONTEND_ENABLED');
    expect(String(job.if)).toContain("'true'");
    expect(job.strategy?.matrix).toBeUndefined();
    const text = JSON.stringify(job);
    expect(text).toContain('.lighthouserc.stage8.json');
    expect(text).toContain('lighthouse-verdict.mjs');
    expect(text).toContain('evidence-performance-lighthouse-budget-');
    expect(text).toContain('LIGHTHOUSE_DISPERSION_MEASURED');
    const upload = job.steps.find((step) =>
      String(step.with?.name ?? '').includes(
        'evidence-performance-lighthouse-budget-'
      )
    );
    expect(upload?.if).toBe('always()');
  });

  it('authorizes skip only when FRONTEND_ENABLED != true', () => {
    const needs = { [jobName]: { result: 'skipped' } };
    expect(
      evaluateStageAggregator({
        mode: 'stage8-performance',
        needs,
        frontendEnabled: '',
      })
    ).toEqual([]);
    expect(
      evaluateStageAggregator({
        mode: 'stage8-performance',
        needs,
        frontendEnabled: 'false',
      })
    ).toEqual([]);
    expect(
      evaluateStageAggregator({
        mode: 'stage8-performance',
        needs,
        frontendEnabled: 'true',
      })
    ).toEqual([`${jobName}: skipped`]);
  });

  it('failure or skip with frontend enabled fails the aggregator', () => {
    expect(
      evaluateStageAggregator({
        mode: 'stage8-performance',
        needs: { [jobName]: { result: 'failure' } },
        frontendEnabled: 'false',
      })
    ).toEqual([`${jobName}: failure`]);
    const aggregator = deploy.jobs['stage8-performance-complete'];
    expect(aggregator.needs).toEqual(expect.arrayContaining([jobName]));
    expect(JSON.stringify(aggregator)).toContain('FRONTEND_ENABLED');
  });
});
