import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse, parseAllDocuments } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  CANARY_WEIGHTS,
  DEFAULT_BASELINE_PATH,
  DEFAULT_MANIFEST_DIR,
  REPORT_KIND,
  evaluateAnalysisRun,
  evaluateBaseline,
  evaluateGate,
  evaluateManifests,
} from './stage10-canary-analysis-rollback.mjs';

const CLI = fileURLToPath(
  new URL('./stage10-canary-analysis-rollback.mjs', import.meta.url)
);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const deploy = parse(
  fs.readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8')
);
const baseline = JSON.parse(
  fs.readFileSync(path.join(ROOT, DEFAULT_BASELINE_PATH), 'utf8')
);

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function loadManifestDocs(dir = DEFAULT_MANIFEST_DIR) {
  const abs = path.join(ROOT, dir);
  const docs = [];
  for (const name of fs.readdirSync(abs).sort()) {
    if (!/\.(ya?ml|json)$/i.test(name)) continue;
    const parsed = parseAllDocuments(
      fs.readFileSync(path.join(abs, name), 'utf8')
    );
    for (const doc of parsed) {
      if (Array.isArray(doc.errors) && doc.errors.length > 0) {
        throw doc.errors[0];
      }
      docs.push(doc.toJS());
    }
  }
  return docs;
}

function analysisRun({
  phase = 'Successful',
  metricResults = [
    {
      name: 'error-rate',
      phase: 'Successful',
      measurements: [{ value: '0.01' }],
    },
    {
      name: 'latency-p95',
      phase: 'Successful',
      measurements: [{ value: '250' }],
    },
    {
      name: 'request-volume',
      phase: 'Successful',
      measurements: [{ value: '120' }],
    },
  ],
} = {}) {
  return {
    apiVersion: 'argoproj.io/v1alpha1',
    kind: 'AnalysisRun',
    metadata: { name: 'canary-analysis-step', namespace: 'production' },
    spec: {},
    status: { phase, metricResults },
  };
}

function writeTemp(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canary-analysis-'));
  createdDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(
      path.join(dir, name),
      typeof content === 'string' ? content : JSON.stringify(content, null, 2)
    );
  }
  return dir;
}

function runCli(args) {
  try {
    const stdout = execFileSync(process.execPath, [CLI, ...args], {
      cwd: ROOT,
      stdio: 'pipe',
    });
    return { code: 0, output: stdout.toString() };
  } catch (error) {
    return {
      code: error.status,
      output: `${error.stdout?.toString() ?? ''}${error.stderr?.toString() ?? ''}`,
    };
  }
}

describe('manifests de Argo Rollouts (tasks 1.1, 1.2, 1.4)', () => {
  it('passes with the versioned manifests and Stage 8 baseline', () => {
    const result = evaluateManifests({
      docs: loadManifestDocs(),
      baseline,
    });
    expect(result.status).toBe('PASS');
    expect(result.errors).toEqual([]);
    expect(result.rollouts).toHaveLength(1);
    expect(result.rollouts[0].weights).toEqual([5, 25, 50, 100]);
    expect(result.rollouts[0].analyses).toBe(CANARY_WEIGHTS.length);
    expect(result.analysisTemplates[0].metrics.length).toBeGreaterThan(0);
    expect(result.minRequests.status).toBe('ADVISORY');
  });

  it('requires len(result) > 0 in every successCondition', () => {
    const docs = loadManifestDocs();
    const template = docs.find((doc) => doc.kind === 'AnalysisTemplate');
    template.spec.metrics[0].successCondition = 'result[0] < 0.05';
    const result = evaluateManifests({ docs, baseline });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('len(result) > 0');
  });

  it('fails when the baseline is missing or invalid', () => {
    expect(evaluateBaseline(null).status).toBe('FAIL');
    expect(evaluateBaseline({ thresholds: { p95Ms: 500 } }).status).toBe(
      'FAIL'
    );
    const result = evaluateManifests({
      docs: loadManifestDocs(),
      baseline: null,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('baseline');
  });

  it('fails when a manifest threshold does not match the Stage 8 baseline', () => {
    const docs = loadManifestDocs();
    const template = docs.find((doc) => doc.kind === 'AnalysisTemplate');
    template.spec.metrics[0].successCondition =
      'len(result) > 0 && result[0] < 0.10';
    const result = evaluateManifests({ docs, baseline });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('baseline Stage 8 errorRate');
  });

  it('fails when steps are not 5->25->50->100 with analysis per step', () => {
    const docs = loadManifestDocs();
    const rollout = docs.find((doc) => doc.kind === 'Rollout');
    rollout.spec.strategy.canary.steps = [
      { setWeight: 5 },
      {
        analysis: { templates: [{ templateName: 'canary-analysis' }] },
      },
      { setWeight: 100 },
    ];
    const result = evaluateManifests({ docs, baseline });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('5->25->50->100');
  });

  it('fails when a weight has no analysis step after it', () => {
    const docs = loadManifestDocs();
    const rollout = docs.find((doc) => doc.kind === 'Rollout');
    const analysis = {
      analysis: { templates: [{ templateName: 'canary-analysis' }] },
    };
    rollout.spec.strategy.canary.steps = [
      { setWeight: 5 },
      { setWeight: 25 },
      { setWeight: 50 },
      { setWeight: 100 },
      analysis,
      analysis,
      analysis,
      analysis,
    ];
    const result = evaluateManifests({ docs, baseline });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('seguido de su propio analysis');
  });

  it('fails when auto-rollback (abortScaleDownDelaySeconds) is missing', () => {
    const docs = loadManifestDocs();
    const rollout = docs.find((doc) => doc.kind === 'Rollout');
    delete rollout.spec.strategy.canary.abortScaleDownDelaySeconds;
    const result = evaluateManifests({ docs, baseline });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('abortScaleDownDelaySeconds');
  });

  it('fails when an analysis step references an unknown AnalysisTemplate', () => {
    const docs = loadManifestDocs();
    const rollout = docs.find((doc) => doc.kind === 'Rollout');
    rollout.spec.strategy.canary.steps[1].analysis.templates[0].templateName =
      'missing-template';
    const result = evaluateManifests({ docs, baseline });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('missing-template');
  });

  it('fails when failureLimit or inconclusiveLimit is missing', () => {
    const docs = loadManifestDocs();
    const template = docs.find((doc) => doc.kind === 'AnalysisTemplate');
    delete template.spec.metrics[0].failureLimit;
    delete template.spec.metrics[1].inconclusiveLimit;
    const result = evaluateManifests({ docs, baseline });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('failureLimit');
    expect(result.errors.join(' ')).toContain('inconclusiveLimit');
  });
});

describe('AnalysisRun (tasks 2.1, 1.5, inconcluso, auto-rollback)', () => {
  it('smoke: fails when an AnalysisRun has empty data (len(result) == 0)', () => {
    const result = evaluateAnalysisRun({
      analysisRun: analysisRun({
        phase: 'Successful',
        metricResults: [
          {
            name: 'error-rate',
            phase: 'Successful',
            measurements: [],
          },
        ],
      }),
      baseline,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('len(result) == 0');
    expect(result.action).toBe('abort');
    expect(result.canaryWeight).toBe(0);
    expect(result.autoRollback).toBe(true);
  });

  it('fails when every metric result has empty measurements', () => {
    const result = evaluateAnalysisRun({
      analysisRun: analysisRun({
        metricResults: [
          { name: 'error-rate', phase: 'Successful', measurements: [] },
          { name: 'latency-p95', phase: 'Successful', measurements: [] },
          { name: 'request-volume', phase: 'Successful', measurements: [] },
        ],
      }),
      baseline,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors).toHaveLength(3);
  });

  it('fails when the baseline is missing', () => {
    const result = evaluateAnalysisRun({
      analysisRun: analysisRun(),
      baseline: null,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('baseline');
  });

  it('passes with valid samples under the baseline thresholds', () => {
    const result = evaluateAnalysisRun({
      analysisRun: analysisRun(),
      baseline,
    });
    expect(result.verdict).toBe('PASS');
    expect(result.action).toBe('continue');
    expect(result.autoRollback).toBe(false);
    expect(result.canaryWeight).toBeNull();
    expect(result.minRequests.status).toBe('ADVISORY');
  });

  it('fails and triggers auto-rollback (weight 0) when a threshold is exceeded', () => {
    const result = evaluateAnalysisRun({
      analysisRun: analysisRun({
        metricResults: [
          {
            name: 'error-rate',
            phase: 'Successful',
            measurements: [{ value: '0.07' }],
          },
        ],
      }),
      baseline,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.action).toBe('abort');
    expect(result.canaryWeight).toBe(0);
    expect(result.autoRollback).toBe(true);
  });

  it('fails when latency exceeds the baseline p95Ms', () => {
    const result = evaluateAnalysisRun({
      analysisRun: analysisRun({
        metricResults: [
          {
            name: 'latency-p95',
            phase: 'Successful',
            measurements: [{ value: '520' }],
          },
        ],
      }),
      baseline,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.canaryWeight).toBe(0);
  });

  it('pauses on an inconclusive AnalysisRun and requires a human decision', () => {
    const result = evaluateAnalysisRun({
      analysisRun: analysisRun({ phase: 'Inconclusive' }),
      baseline,
    });
    expect(result.verdict).toBe('INCONCLUSIVE');
    expect(result.action).toBe('pause');
    expect(result.humanDecision).toBe('resume|abort');
    expect(result.canaryWeight).toBeNull();
    expect(result.autoRollback).toBe(false);
  });

  it('pauses when a metric phase is inconclusive', () => {
    const result = evaluateAnalysisRun({
      analysisRun: analysisRun({
        metricResults: [
          {
            name: 'error-rate',
            phase: 'Inconclusive',
            measurements: [{ value: '0.01' }],
          },
        ],
      }),
      baseline,
    });
    expect(result.verdict).toBe('INCONCLUSIVE');
    expect(result.action).toBe('pause');
  });

  it('fails closed on an unknown phase', () => {
    const result = evaluateAnalysisRun({
      analysisRun: analysisRun({ phase: 'Weird' }),
      baseline,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.canaryWeight).toBe(0);
  });

  it('keeps the min requests threshold advisory when it is undefined', () => {
    const result = evaluateAnalysisRun({
      analysisRun: analysisRun({
        metricResults: [
          {
            name: 'request-volume',
            phase: 'Successful',
            measurements: [{ value: '2' }],
          },
        ],
      }),
      baseline,
    });
    expect(result.verdict).toBe('PASS');
    expect(result.minRequests.status).toBe('ADVISORY');
    expect(result.warnings.join(' ')).toContain('advisory');
  });

  it('enforces the min requests threshold when it is defined', () => {
    const ok = evaluateAnalysisRun({
      analysisRun: analysisRun({
        metricResults: [
          {
            name: 'request-volume',
            phase: 'Successful',
            measurements: [{ value: '200' }],
          },
        ],
      }),
      baseline,
      minRequests: 100,
    });
    expect(ok.verdict).toBe('PASS');
    expect(ok.minRequests.status).toBe('ENFORCED');
    expect(ok.minRequests.value).toBe(100);
  });

  it('handles low traffic with extend or health-only canary', () => {
    const low = evaluateAnalysisRun({
      analysisRun: analysisRun({
        metricResults: [
          {
            name: 'request-volume',
            phase: 'Successful',
            measurements: [{ value: '5' }],
          },
        ],
      }),
      baseline,
      minRequests: 100,
    });
    expect(low.verdict).toBe('LOW-TRAFFIC');
    expect(low.action).toBe('extend');
    const health = evaluateAnalysisRun({
      analysisRun: analysisRun({
        metricResults: [
          {
            name: 'request-volume',
            phase: 'Successful',
            measurements: [{ value: '5' }],
          },
        ],
      }),
      baseline,
      minRequests: 100,
      lowTrafficPolicy: 'health-only',
    });
    expect(health.verdict).toBe('LOW-TRAFFIC');
    expect(health.action).toBe('health-only');
  });

  it('fails closed on an invalid min requests value', () => {
    const result = evaluateAnalysisRun({
      analysisRun: analysisRun(),
      baseline,
      minRequests: 'abc',
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('min-requests invalido');
  });

  it('fails closed on an invalid low traffic policy', () => {
    const result = evaluateAnalysisRun({
      analysisRun: analysisRun(),
      baseline,
      lowTrafficPolicy: 'ignore',
    });
    expect(result.verdict).toBe('FAIL');
  });
});

describe('gate + CLI', () => {
  it('combines manifests and AnalysisRun in the report', () => {
    const report = evaluateGate({
      docs: loadManifestDocs(),
      baseline,
      analysisRun: analysisRun(),
      now: new Date('2026-12-19T00:00:00Z'),
    });
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.generatedAt).toBe('2026-12-19T00:00:00.000Z');
    expect(report.manifests.rollouts[0].weights).toEqual([5, 25, 50, 100]);
  });

  it('CLI PASS exits 0 and writes the report', () => {
    const dir = writeTemp({});
    const out = path.join(dir, 'report.json');
    const result = runCli(['--out', out]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('PASS');
    expect(report.manifests.files).toEqual([DEFAULT_MANIFEST_DIR]);
  });

  it('CLI fails (exit 1) on an AnalysisRun with empty data', () => {
    const dir = writeTemp({
      'analysis-run.json': analysisRun({
        metricResults: [
          { name: 'error-rate', phase: 'Successful', measurements: [] },
        ],
      }),
    });
    const out = path.join(dir, 'report.json');
    const result = runCli([
      '--analysis-run',
      path.join(dir, 'analysis-run.json'),
      '--out',
      out,
    ]);
    expect(result.code).toBe(1);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('FAIL');
    expect(report.action).toBe('abort');
    expect(report.canaryWeight).toBe(0);
  });

  it('CLI exits 3 (pause) on an inconclusive AnalysisRun', () => {
    const dir = writeTemp({
      'analysis-run.json': analysisRun({ phase: 'Inconclusive' }),
    });
    const out = path.join(dir, 'report.json');
    const result = runCli([
      '--analysis-run',
      path.join(dir, 'analysis-run.json'),
      '--out',
      out,
    ]);
    expect(result.code).toBe(3);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('INCONCLUSIVE');
    expect(report.action).toBe('pause');
  });

  it('CLI fails (exit 1) when the manifests are missing', () => {
    const dir = writeTemp({});
    const result = runCli([
      '--manifests',
      path.join(dir, 'does-not-exist'),
      '--out',
      path.join(dir, 'report.json'),
    ]);
    expect(result.code).toBe(1);
  });

  it('wires the Stage 10 job in deploy.yml with needs and if: success()', () => {
    const job = deploy.jobs['cd-stage10-canary-analysis-rollback'];
    expect(job).toBeTruthy();
    expect(job.needs).toEqual(['cd-stage10-traffic-router']);
    expect(job.if).toBe('success()');
    expect(deploy.jobs['cd-stage10-traffic-router']).toBeTruthy();
    const scriptStep = job.steps.find(
      (step) =>
        typeof step.run === 'string' &&
        step.run.includes('scripts/ci/stage10-canary-analysis-rollback.mjs')
    );
    expect(scriptStep).toBeTruthy();
    expect(scriptStep.run).toContain('deploy/argo-rollouts');
    expect(scriptStep.run).toContain('e2e/performance/baseline.json');
    const upload = job.steps.find((step) =>
      String(step.uses ?? '').startsWith('actions/upload-artifact@')
    );
    expect(upload?.with?.name).toBe(
      'evidence-stage10-canary-analysis-rollback-${{ github.run_id }}'
    );
  });
});
