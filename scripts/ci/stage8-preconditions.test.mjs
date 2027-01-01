import fs, { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  K6_CPU_LIMIT_PCT,
  evaluateAwsVolume,
  evaluateK6Cpu,
  evaluateParity,
  evaluateStage8Preconditions,
} from './stage8-preconditions.mjs';
import { evaluateLoadGate } from './load-gate-verdict.mjs';
import { evaluateStageAggregator } from './stage-aggregator-verdict.mjs';

const CLI = fileURLToPath(
  new URL('./stage8-preconditions.mjs', import.meta.url)
);
const deploy = parse(
  readFileSync(
    new URL('../../.github/workflows/deploy.yml', import.meta.url),
    'utf8'
  )
);
const parityManifest = JSON.parse(
  readFileSync(
    new URL('../../docs/ci-cd/stage8-parity.json', import.meta.url),
    'utf8'
  )
);

const STAGE8_JOBS = [
  'stage8-preconditions',
  'performance-lighthouse-budget',
  'performance-perf-smoke',
  'performance-load-test-gate',
  'performance-autoscaling-validation',
  'performance-spike-test',
  'performance-rate-limit-load',
];

describe('Stage 8 ordering and concurrency', () => {
  it('runs Stage 8 jobs only when Stage 7 is success and never with always()', () => {
    for (const name of STAGE8_JOBS) {
      const job = deploy.jobs[name];
      expect(job, name).toBeTruthy();
      const needsDeployStaging =
        job.needs.includes('deploy-staging') ||
        job.needs.includes('performance-perf-smoke') ||
        job.needs.includes('performance-load-test-gate');
      expect(needsDeployStaging, name).toBe(true);
      const direct = job.needs.includes('stage7-complete');
      // El load gate depende del perf smoke, que a su vez exige Stage 7 green.
      const viaSmoke = job.needs.includes('performance-perf-smoke');
      // rate-limit-load depende del load gate, que a su vez exige Stage 7 green.
      const viaLoad = job.needs.includes('performance-load-test-gate');
      expect(direct || viaSmoke || viaLoad, name).toBe(true);
      if (direct) {
        expect(String(job.if), name).toContain(
          "needs.stage7-complete.result == 'success'"
        );
      } else if (viaSmoke) {
        expect(String(job.if), name).toContain(
          "needs.performance-perf-smoke.result == 'success'"
        );
      } else if (viaLoad) {
        expect(String(job.if), name).toContain(
          "needs.performance-load-test-gate.result == 'success'"
        );
      }
      expect(String(job.if), name).not.toContain('always()');
    }
  });

  it('serializes Stage 8 in the deploy-staging concurrency group', () => {
    for (const name of STAGE8_JOBS) {
      expect(deploy.jobs[name].concurrency).toMatchObject({
        group: 'deploy-staging',
        'cancel-in-progress': false,
      });
    }
  });

  it('runs the preconditions job after Stage 7 and deploy-staging (digest)', () => {
    const job = deploy.jobs['stage8-preconditions'];
    expect(job.needs).toEqual(
      expect.arrayContaining(['stage7-complete', 'deploy-staging'])
    );
    const text = JSON.stringify(job);
    expect(text).toContain('scripts/ci/stage8-preconditions.mjs');
    expect(text).toContain('docs/ci-cd/stage8-parity.json');
    expect(text).toContain('evidence-performance-preconditions-');
    expect(text).toContain('deploy-staging.outputs.digest');
  });
});

describe('Stage 8 parity documented', () => {
  it('accepts the versioned parity manifest as equal → capacity', () => {
    const parity = evaluateParity(parityManifest);
    expect(parity.documented).toBe(true);
    expect(parity.equal).toBe(true);
    expect(parity.capacityClaim).toBe('capacity');
    expect(parity.differences).toEqual([]);
  });

  it('records comparative-only when staging differs from production', () => {
    const mismatch = {
      ...parityManifest,
      staging: { ...parityManifest.staging, replicas: '1-3' },
    };
    const parity = evaluateParity(mismatch);
    expect(parity.equal).toBe(false);
    expect(parity.capacityClaim).toBe('comparative-only');
    expect(parity.differences).toEqual(['replicas']);
  });

  it('treats missing/empty parity as undocumented → comparative-only', () => {
    expect(evaluateParity({}).documented).toBe(false);
    expect(evaluateParity({}).capacityClaim).toBe('comparative-only');
    const empty = {
      ...parityManifest,
      production: { ...parityManifest.production, hpa: '' },
    };
    expect(evaluateParity(empty).capacityClaim).toBe('comparative-only');
  });
});

describe('Stage 8 per-run registry (k6 tags)', () => {
  it('records digest/commit/runner/date and emits them as k6 tags', () => {
    const result = evaluateStage8Preconditions({
      stage7Result: 'success',
      parityManifest,
      registry: {
        digest: 'sha256:abc',
        commit: 'deadbeef',
        runner: 'ubuntu-24.04',
        date: '2026-01-15T12:00:00.000Z',
      },
      thirdPartiesStubbed: true,
      dataSeeded: true,
      dataCleaned: true,
    });
    expect(result.registry.tags).toEqual({
      digest: 'sha256:abc',
      commit: 'deadbeef',
      runner: 'ubuntu-24.04',
      date: '2026-01-15T12:00:00.000Z',
    });

    for (const file of [
      'e2e/performance/load-test.js',
      'e2e/performance/perf-smoke.js',
      'e2e/performance/autoscaling-load.js',
    ]) {
      const source = readFileSync(
        new URL(`../../${file}`, import.meta.url),
        'utf8'
      );
      expect(source, file).toContain('RUN_DIGEST');
      expect(source, file).toContain('RUN_COMMIT');
      expect(source, file).toContain('RUN_RUNNER');
      expect(source, file).toContain('RUN_DATE');
      expect(source, file).toContain('tags:');
    }
    const loadSource = readFileSync(
      new URL('../../e2e/performance/load-test.js', import.meta.url),
      'utf8'
    );
    expect(loadSource).toContain('registry,');
    const smokeJob = deploy.jobs['performance-perf-smoke'];
    expect(JSON.stringify(smokeJob)).toContain('deploy-staging.outputs.digest');
    expect(JSON.stringify(deploy.jobs['performance-load-test-gate'])).toContain(
      'RUN_DATE'
    );
    expect(
      JSON.stringify(deploy.jobs['performance-autoscaling-validation'])
    ).toContain('RUN_RUNNER');
  });
});

describe('Stage 8 k6 generator CPU <= 80%', () => {
  it('accepts CPU up to 80% and marks over 80% invalid', () => {
    expect(K6_CPU_LIMIT_PCT).toBe(80);
    expect(evaluateK6Cpu(80).valid).toBe(true);
    expect(evaluateK6Cpu(65).valid).toBe(true);
    expect(evaluateK6Cpu(81).valid).toBe(false);
    expect(evaluateK6Cpu(81).note).toContain('INVÁLIDA');
    expect(evaluateK6Cpu(null).valid).toBe(true);
  });

  it('carga INVÁLIDA en load gate cuando CPU > 80%', () => {
    const summary = {
      metrics: {
        http_req_duration: { values: { 'p(95)': 100 } },
        http_req_failed: { values: { rate: 0 } },
        dropped_iterations: { values: { count: 0 } },
        http_429: { values: { count: 0 } },
      },
    };
    const result = evaluateLoadGate({
      summary,
      thresholds: { p95Ms: 500, errorRate: 0.05 },
      priorRuns: 5,
      k6CpuPct: 95,
    });
    expect(result.status).toBe('INVALID');
    expect(result.blocking).toBe(false);
    expect(result.errors.join(' ')).toContain('CPU k6');
  });

  it('workflow samples CPU and passes --k6-cpu-pct to the verdict', () => {
    const gateText = JSON.stringify(deploy.jobs['performance-load-test-gate']);
    expect(gateText).toContain('k6-cpu-pct.txt');
    expect(gateText).toContain('--k6-cpu-pct');
    expect(gateText).toContain('ps -p');
  });
});

describe('Stage 8 AWS volume and data/third-party flags', () => {
  it('keeps load at smoke level without AWS approval or EKS confirmation', () => {
    expect(evaluateAwsVolume({}).volumeMode).toBe('smoke-level');
    expect(
      evaluateAwsVolume({ approvalRef: 'ref', simulatedEventsWeeks: 1 })
        .volumeMode
    ).toBe('smoke-level');
    expect(
      evaluateAwsVolume({ approvalRef: '', eksConfirmationRef: 'case' })
        .volumeMode
    ).toBe('smoke-level');
  });

  it('allows full volume with approval + written EKS confirmation or >=2 weeks simulated events', () => {
    expect(
      evaluateAwsVolume({ approvalRef: 'ref', eksConfirmationRef: 'case' })
        .volumeMode
    ).toBe('full');
    expect(
      evaluateAwsVolume({ approvalRef: 'ref', simulatedEventsWeeks: 2 })
        .volumeMode
    ).toBe('full');
  });

  it('workflow lowers rate/duration to smoke level when approval is empty', () => {
    const gateText = JSON.stringify(deploy.jobs['performance-load-test-gate']);
    expect(gateText).toContain('AWS_PENTEST_APPROVAL_REF');
    expect(gateText).toContain('AWS_EKS_CONFIRMATION_REF');
    expect(gateText).toContain('volumen en nivel smoke');
    expect(gateText).toContain('export LOAD_RATE=2');
  });

  it('reports third-party stub and data seeded/cleaned flags', () => {
    const missing = evaluateStage8Preconditions({
      stage7Result: 'success',
      parityManifest,
      aws: { approvalRef: 'ref', eksConfirmationRef: 'case' },
    });
    expect(missing.thirdPartiesStubbed).toBe(false);
    expect(missing.data).toEqual({ seeded: false, cleaned: false });
    expect(missing.errors.join(' ')).toContain('terceros');
    expect(missing.errors.join(' ')).toContain('sembrados');
    expect(missing.errors.join(' ')).toContain('limpiados');

    const ok = evaluateStage8Preconditions({
      stage7Result: 'success',
      parityManifest,
      aws: { approvalRef: 'ref', eksConfirmationRef: 'case' },
      thirdPartiesStubbed: true,
      dataSeeded: true,
      dataCleaned: true,
    });
    expect(ok.errors).toEqual([]);
    expect(ok.afterStage7).toBe(true);
  });

  it('CLI writes the preconditions report', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stage8-pre-'));
    const out = path.join(dir, 'preconditions.json');
    execFileSync(process.execPath, [CLI, '--out', out], {
      env: {
        ...process.env,
        STAGE7_RESULT: 'success',
        RUN_DIGEST: 'sha256:abc',
        RUN_COMMIT: 'deadbeef',
        RUN_RUNNER: 'ubuntu-24.04',
        AWS_PENTEST_APPROVAL_REF: 'ref',
        AWS_EKS_CONFIRMATION_REF: 'case',
        THIRD_PARTIES_STUBBED: 'true',
        STAGE8_DATA_SEEDED: 'true',
        STAGE8_DATA_CLEANED: 'true',
      },
      stdio: 'pipe',
    });
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report).toMatchObject({
      version: 1,
      kind: 'stage8-preconditions',
      afterStage7: true,
    });
    expect(report.parity.capacityClaim).toBe('capacity');
    expect(report.aws.volumeMode).toBe('full');
    expect(report.registry.tags.commit).toBe('deadbeef');
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('Stage 8 aggregator modes ownership', () => {
  it('registers stage8-performance and stage8-complete', () => {
    expect(
      evaluateStageAggregator({ mode: 'stage8-performance', needs: {} })
    ).toEqual([]);
    expect(
      evaluateStageAggregator({
        mode: 'stage8-complete',
        needs: { 'stage8-performance-complete': { result: 'success' } },
      })
    ).toEqual([]);
    expect(
      evaluateStageAggregator({
        mode: 'stage8-complete',
        needs: { 'stage8-performance-complete': { result: 'failure' } },
      })
    ).toEqual(['stage8-performance-complete: failure']);
  });

  it('authorizes conditional skips only for lighthouse and autoscaling with their condition off', () => {
    const lighthouse = {
      'performance-lighthouse-budget': { result: 'skipped' },
    };
    const autoscaling = {
      'performance-autoscaling-validation': { result: 'skipped' },
    };
    expect(
      evaluateStageAggregator({ mode: 'stage8-performance', needs: lighthouse })
    ).toEqual([]);
    expect(
      evaluateStageAggregator({
        mode: 'stage8-performance',
        needs: lighthouse,
        frontendEnabled: 'true',
      })
    ).toEqual(['performance-lighthouse-budget: skipped']);
    expect(
      evaluateStageAggregator({
        mode: 'stage8-performance',
        needs: autoscaling,
      })
    ).toEqual([]);
    expect(
      evaluateStageAggregator({
        mode: 'stage8-performance',
        needs: autoscaling,
        prodHpaEnabled: 'true',
      })
    ).toEqual(['performance-autoscaling-validation: skipped']);
    // rate-limit-load condicional.
    const rateLimit = {
      'performance-rate-limit-load': { result: 'skipped' },
    };
    expect(
      evaluateStageAggregator({
        mode: 'stage8-performance',
        needs: rateLimit,
      })
    ).toEqual([]);
    expect(
      evaluateStageAggregator({
        mode: 'stage8-performance',
        needs: rateLimit,
        rateLimitActive: 'true',
      })
    ).toEqual(['performance-rate-limit-load: skipped']);
    // Jobs no condicionales: su skip nunca está autorizado.
    for (const name of [
      'stage8-preconditions',
      'performance-perf-smoke',
      'performance-load-test-gate',
    ]) {
      expect(
        evaluateStageAggregator({
          mode: 'stage8-performance',
          needs: { [name]: { result: 'skipped' } },
        })
      ).toEqual([`${name}: skipped`]);
    }
  });

  it('aggregators stage8-performance-complete and stage8-complete exist and depend correctly', () => {
    const perf = deploy.jobs['stage8-performance-complete'];
    expect(perf.needs).toEqual(
      expect.arrayContaining([
        'performance-lighthouse-budget',
        'performance-perf-smoke',
        'performance-load-test-gate',
        'performance-autoscaling-validation',
      ])
    );
    expect(JSON.stringify(perf)).toContain('stage8-performance');
    expect(JSON.stringify(perf)).toContain('FRONTEND_ENABLED');
    expect(JSON.stringify(perf)).toContain('PROD_HPA_ENABLED');
    const complete = deploy.jobs['stage8-complete'];
    expect(complete.needs).toContain('stage8-performance-complete');
    expect(JSON.stringify(complete)).toContain('stage8-complete');
  });
});
