import fs, { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  evaluateAutoscaling,
  evaluateHpaParity,
  normalizeHpaList,
} from './autoscaling-validation.mjs';
import {
  collectObservations,
  summarizeObservations,
} from './autoscaling-observe.mjs';
import { evaluateStageAggregator } from './stage-aggregator-verdict.mjs';

const CLI = fileURLToPath(
  new URL('./autoscaling-validation.mjs', import.meta.url)
);
const deploy = parse(
  readFileSync(
    new URL('../../.github/workflows/deploy.yml', import.meta.url),
    'utf8'
  )
);

const behavior = {
  scaleUp: {
    stabilizationWindowSeconds: 0,
    selectPolicy: 'Max',
    policies: [{ type: 'Pods', value: 2, periodSeconds: 60 }],
  },
  scaleDown: {
    stabilizationWindowSeconds: 300,
    policies: [{ type: 'Pods', value: 1, periodSeconds: 60 }],
  },
};

function hpaDoc(overrides = {}) {
  return {
    items: [
      {
        metadata: { name: 'api', namespace: 'staging' },
        spec: {
          scaleTargetRef: {
            apiVersion: 'apps/v1',
            kind: 'Deployment',
            name: 'api',
          },
          minReplicas: 2,
          maxReplicas: 6,
          metrics: [
            {
              type: 'Resource',
              resource: {
                name: 'cpu',
                target: { type: 'Utilization', averageUtilization: 60 },
              },
            },
          ],
          behavior,
          ...overrides,
        },
      },
    ],
  };
}

const observations = {
  loadStartAt: '2026-01-15T12:00:00.000Z',
  loadDropAt: '2026-01-15T12:03:00.000Z',
  samples: [
    {
      at: '2026-01-15T11:59:50.000Z',
      desiredReplicas: 2,
      readyReplicas: 2,
      p95Ms: 120,
    },
    {
      at: '2026-01-15T12:00:10.000Z',
      desiredReplicas: 4,
      readyReplicas: 2,
      p95Ms: 300,
    },
    {
      at: '2026-01-15T12:00:40.000Z',
      desiredReplicas: 4,
      readyReplicas: 4,
      p95Ms: 250,
    },
    {
      at: '2026-01-15T12:01:10.000Z',
      desiredReplicas: 4,
      readyReplicas: 4,
      p95Ms: 110,
    },
    {
      at: '2026-01-15T12:03:20.000Z',
      desiredReplicas: 2,
      readyReplicas: 2,
      p95Ms: 100,
    },
  ],
  nodeLevel: { expected: true, scaled: false },
};

describe('autoscaling HPA parity', () => {
  it('normalizes spec ignoring metadata noise', () => {
    const list = normalizeHpaList(hpaDoc());
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      name: 'api',
      minReplicas: 2,
      maxReplicas: 6,
    });
    expect(list[0].behavior.scaleUp.policies).toHaveLength(1);
  });

  it('accepts identical HPA with explicit behavior', () => {
    const parity = evaluateHpaParity({
      stagingHpa: hpaDoc(),
      prodHpa: hpaDoc(),
    });
    expect(parity.identical).toBe(true);
    expect(parity.behaviorExplicit).toBe(true);
    expect(parity.errors).toEqual([]);
  });

  it('fails when behavior is missing or staging differs from prod', () => {
    const noBehavior = hpaDoc();
    delete noBehavior.items[0].spec.behavior;
    const parity = evaluateHpaParity({
      stagingHpa: noBehavior,
      prodHpa: noBehavior,
    });
    expect(parity.behaviorExplicit).toBe(false);
    expect(parity.errors.join(' ')).toContain('behavior');

    const different = hpaDoc({ maxReplicas: 10 });
    const mismatch = evaluateHpaParity({
      stagingHpa: hpaDoc(),
      prodHpa: different,
    });
    expect(mismatch.identical).toBe(false);
    expect(mismatch.errors.join(' ')).toContain('idéntico');
  });

  it('fails when HPA is absent in staging or production', () => {
    const parity = evaluateHpaParity({
      stagingHpa: { items: [] },
      prodHpa: hpaDoc(),
    });
    expect(parity.identical).toBe(false);
    expect(parity.errors.join(' ')).toContain('staging');
  });
});

describe('autoscaling measurement (scale-out, p95 recovery, scale-in)', () => {
  const parity = evaluateHpaParity({ stagingHpa: hpaDoc(), prodHpa: hpaDoc() });

  it('passes when decision, Ready, p95 recovery and scale-in occur in order', () => {
    const result = evaluateAutoscaling({ parity, observations });
    expect(result.status).toBe('PASS');
    expect(result.scaleOut.decisionAt).toBe('2026-01-15T12:00:10.000Z');
    expect(result.scaleOut.readyAt).toBe('2026-01-15T12:00:40.000Z');
    expect(result.scaleOut.p95RecoveredAt).toBe('2026-01-15T12:01:10.000Z');
    expect(result.scaleIn.decisionAt).toBe('2026-01-15T12:03:20.000Z');
  });

  it('fails when p95 does not recover or scale-in is missing', () => {
    const noRecovery = {
      ...observations,
      samples: observations.samples.map((sample, index) => ({
        ...sample,
        // La muestra pre-carga conserva el baseline (120 ms); el resto no baja de 250 ms.
        p95Ms: index === 0 ? 120 : 250,
      })),
    };
    const failed = evaluateAutoscaling({ parity, observations: noRecovery });
    expect(failed.status).toBe('FAIL');
    expect(failed.errors.join(' ')).toContain('p95');

    const noScaleIn = {
      ...observations,
      samples: observations.samples.filter(
        (sample) =>
          Date.parse(sample.at) < Date.parse('2026-01-15T12:03:00.000Z')
      ),
    };
    const missing = evaluateAutoscaling({ parity, observations: noScaleIn });
    expect(missing.status).toBe('FAIL');
    expect(missing.errors.join(' ')).toContain('scale-in');
  });

  it('records "nivel nodo NO validado" when staging does not scale nodes', () => {
    const result = evaluateAutoscaling({ parity, observations });
    expect(result.nodeLevelValidated).toBe(false);
    expect(result.nodeLevelNote).toBe('nivel nodo NO validado');
  });

  it('marks node level validated when staging scales nodes like prod', () => {
    const result = evaluateAutoscaling({
      parity,
      observations: {
        ...observations,
        nodeLevel: { expected: true, scaled: true },
      },
    });
    expect(result.nodeLevelValidated).toBe(true);
    expect(result.nodeLevelNote).toBe('nivel nodo validado');
  });

  it('uses targetP95Ms when provided', () => {
    const strict = evaluateAutoscaling({
      parity,
      observations,
      targetP95Ms: 100,
    });
    expect(strict.status).toBe('FAIL');
    expect(strict.errors.join(' ')).toContain('100');
  });

  it('CLI writes report and exits 1 on FAIL / 0 on PASS', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autoscaling-'));
    const staging = path.join(dir, 'staging.json');
    const prod = path.join(dir, 'prod.json');
    const obs = path.join(dir, 'obs.json');
    const out = path.join(dir, 'report.json');
    fs.writeFileSync(staging, JSON.stringify(hpaDoc()));
    fs.writeFileSync(prod, JSON.stringify(hpaDoc()));
    fs.writeFileSync(obs, JSON.stringify(observations));

    execFileSync(
      process.execPath,
      [
        CLI,
        '--staging-hpa',
        staging,
        '--prod-hpa',
        prod,
        '--observations',
        obs,
        '--out',
        out,
      ],
      { stdio: 'pipe' }
    );
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report).toMatchObject({
      version: 1,
      kind: 'stage8-autoscaling-validation',
      status: 'PASS',
    });
    expect(report.nodeLevelNote).toBe('nivel nodo NO validado');

    fs.writeFileSync(obs, JSON.stringify({ ...observations, samples: [] }));
    let failed = false;
    try {
      execFileSync(
        process.execPath,
        [
          CLI,
          '--staging-hpa',
          staging,
          '--prod-hpa',
          prod,
          '--observations',
          obs,
          '--out',
          out,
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

describe('autoscaling observation collector', () => {
  it('collects samples with injected hpa/p95 readers', async () => {
    let time = Date.parse('2026-01-15T12:00:00.000Z');
    let calls = 0;
    const now = () => time;
    const sleep = async (ms) => {
      time += ms;
    };
    const { samples } = await collectObservations({
      readHpa: async () => {
        calls += 1;
        return { desiredReplicas: 2 + calls, readyReplicas: 2 };
      },
      readP95: async () => 120,
      now,
      sleep,
      durationSeconds: 10,
      pollIntervalSeconds: 5,
    });
    expect(samples.length).toBe(3);
    expect(samples[0]).toMatchObject({
      desiredReplicas: 3,
      readyReplicas: 2,
      p95Ms: 120,
    });
    expect(
      summarizeObservations({
        t0: 0,
        samples,
        loadStartOffsetSeconds: 5,
        loadDropOffsetSeconds: 10,
      }).loadDropAt
    ).toBe('1970-01-01T00:00:10.000Z');
  });
});

describe('stage8-performance aggregator + workflow wiring', () => {
  const jobName = 'performance-autoscaling-validation';
  const job = deploy.jobs[jobName];

  it('authorizes conditional skip only when PROD_HPA_ENABLED != true', () => {
    const needs = { [jobName]: { result: 'skipped' } };
    expect(
      evaluateStageAggregator({
        mode: 'stage8-performance',
        needs,
        prodHpaEnabled: '',
      })
    ).toEqual([]);
    expect(
      evaluateStageAggregator({
        mode: 'stage8-performance',
        needs,
        prodHpaEnabled: 'false',
      })
    ).toEqual([]);
    expect(
      evaluateStageAggregator({
        mode: 'stage8-performance',
        needs,
        prodHpaEnabled: 'true',
      })
    ).toEqual([`${jobName}: skipped`]);
  });

  it('fails stage8-performance on failure or unauthorized skip', () => {
    expect(
      evaluateStageAggregator({
        mode: 'stage8-performance',
        needs: { [jobName]: { result: 'failure' } },
        prodHpaEnabled: 'false',
      })
    ).toEqual([`${jobName}: failure`]);
    expect(
      evaluateStageAggregator({
        mode: 'stage8-performance',
        needs: { 'other-job': { result: 'skipped' } },
        prodHpaEnabled: 'false',
      })
    ).toEqual(['other-job: skipped']);
  });

  it('stage8-complete requires stage8-performance-complete success', () => {
    expect(
      evaluateStageAggregator({
        mode: 'stage8-complete',
        needs: { 'stage8-performance-complete': { result: 'success' } },
      })
    ).toEqual([]);
    expect(
      evaluateStageAggregator({
        mode: 'stage8-complete',
        needs: { 'stage8-performance-complete': { result: 'skipped' } },
      })
    ).toEqual(['stage8-performance-complete: skipped']);
  });

  it('workflow job is conditional on prod HPA and runs parity + measurement', () => {
    expect(job).toBeTruthy();
    expect(job.if).toContain('PROD_HPA_ENABLED');
    expect(String(job.if)).toContain("'true'");
    expect(job.needs).toContain('stage7-complete');
    expect(job.strategy?.matrix).toBeUndefined();
    const text = JSON.stringify(job);
    expect(text).toContain('scripts/ci/autoscaling-validation.mjs');
    expect(text).toContain('scripts/ci/autoscaling-observe.mjs');
    expect(text).toContain('autoscaling-load.js');
    expect(text).toContain('evidence-performance-autoscaling-validation-');
    expect(text).toContain('nivel nodo');
    expect(text).toContain('kubectl');
  });

  it('workflow registers stage8-performance-complete and stage8-complete in the aggregator', () => {
    const quality = deploy.jobs['stage8-performance-complete'];
    expect(quality).toBeTruthy();
    expect(quality.needs).toEqual(expect.arrayContaining([jobName]));
    expect(JSON.stringify(quality)).toContain('stage8-performance');
    expect(JSON.stringify(quality)).toContain('PROD_HPA_ENABLED');
    const complete = deploy.jobs['stage8-complete'];
    expect(complete).toBeTruthy();
    expect(complete.needs).toEqual(
      expect.arrayContaining(['stage8-performance-complete'])
    );
    expect(JSON.stringify(complete)).toContain('stage8-complete');
  });

  it('load script requires endpoint and URL (fail-closed)', () => {
    const load = readFileSync(
      new URL('../../e2e/performance/autoscaling-load.js', import.meta.url),
      'utf8'
    );
    expect(load).toContain('AUTOSCALING_LOAD_PATH es obligatorio');
    expect(load).toContain('STAGING_URL es obligatorio');
    expect(load).toContain('ramping-arrival-rate');
  });
});
