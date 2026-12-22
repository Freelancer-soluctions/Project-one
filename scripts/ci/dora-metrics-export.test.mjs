import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  METRIC_KEYS,
  REPORT_KIND,
  collectGithubHistory,
  computeDoraMetrics,
  normalizeHistory,
  renderSummaryMarkdown,
} from './dora-metrics-export.mjs';

const CLI = fileURLToPath(
  new URL('./dora-metrics-export.mjs', import.meta.url)
);
const workflowText = fs.readFileSync(
  new URL('../../.github/workflows/dora-metrics.yml', import.meta.url),
  'utf8'
);
const workflow = parse(workflowText);

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const NOW = '2026-12-18T00:00:00.000Z';

function deployment(overrides = {}) {
  return {
    id: 'd1',
    environment: 'production',
    sha: 'aaa',
    ref: 'main',
    status: 'success',
    firstCommitAt: '2026-12-16T00:00:00.000Z',
    deployedAt: '2026-12-17T00:00:00.000Z',
    ...overrides,
  };
}

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dora-'));
  createdDirs.push(dir);
  return dir;
}

describe('normalizeHistory', () => {
  it('accepts a list or { deployments } and normalizes status/environment/rework', () => {
    const entries = normalizeHistory({
      deployments: [
        deployment({ status: 'succeeded' }),
        deployment({
          id: 'd2',
          status: 'failure',
          ref: 'hotfix/urgent',
          environment: 'Staging',
        }),
      ],
    });
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      status: 'success',
      environment: 'production',
      rework: false,
    });
    expect(entries[1]).toMatchObject({
      status: 'failed',
      environment: 'staging',
      rework: true,
    });
  });

  it('rejects invalid history or missing deployedAt', () => {
    expect(() => normalizeHistory({})).toThrow(/deploy history inválido/);
    expect(() => normalizeHistory([{ status: 'success' }])).toThrow(
      /deployedAt/
    );
  });
});

describe('computeDoraMetrics', () => {
  it('exports all five DORA metrics with expected values from a fixture', () => {
    const report = computeDoraMetrics({
      now: NOW,
      days: 30,
      deployments: [
        // Successful, lead time 24h
        deployment({
          id: 'd1',
          firstCommitAt: '2026-12-16T00:00:00.000Z',
          deployedAt: '2026-12-17T00:00:00.000Z',
        }),
        // Successful, lead time 48h
        deployment({
          id: 'd2',
          firstCommitAt: '2026-12-14T00:00:00.000Z',
          deployedAt: '2026-12-16T00:00:00.000Z',
        }),
        // Failed, recovered by the next success (24h later)
        deployment({
          id: 'd3',
          status: 'failure',
          deployedAt: '2026-12-10T00:00:00.000Z',
        }),
        // Next success recovers d3 (24h after d3)
        deployment({
          id: 'd4',
          firstCommitAt: '2026-12-10T12:00:00.000Z',
          deployedAt: '2026-12-11T00:00:00.000Z',
        }),
        // Rework (hotfix)
        deployment({
          id: 'd5',
          ref: 'hotfix/patch',
          firstCommitAt: '2026-12-12T00:00:00.000Z',
          deployedAt: '2026-12-12T12:00:00.000Z',
        }),
        // Non-production: ignored
        deployment({
          id: 'd6',
          environment: 'staging',
          deployedAt: '2026-12-17T00:00:00.000Z',
        }),
        // Outside window (before 2026-11-18): ignored
        deployment({
          id: 'd7',
          deployedAt: '2026-11-01T00:00:00.000Z',
        }),
      ],
    });

    expect(report.kind).toBe(REPORT_KIND);
    expect(report.source).toBe('https://dora.dev/');
    expect(report.metricsPresent).toEqual(METRIC_KEYS);
    expect(report.allFivePresent).toBe(true);
    expect(report.verdict).toBe('REPORT');
    expect(report.totals).toMatchObject({
      production: 6,
      inWindow: 5,
      successful: 4,
      failed: 1,
      rework: 1,
    });

    // 1. Change lead time: median of [24, 48, 12, 12] = 18h
    expect(report.metrics.changeLeadTime).toMatchObject({
      valueHours: 18,
      sampleSize: 4,
    });
    // 2. Deployment frequency: 4 successes / 30 days
    expect(report.metrics.deploymentFrequency).toMatchObject({
      count: 4,
      value: 0.13,
      unit: 'deployments/day',
    });
    // 3. Recovery time: d3 → d4 = 24h
    expect(report.metrics.failedDeploymentRecoveryTime).toMatchObject({
      valueHours: 24,
      sampleSize: 1,
    });
    // 4. Change fail rate: 1/5 = 20%
    expect(report.metrics.changeFailureRate).toMatchObject({
      value: 20,
      percent: 20,
      failures: 1,
      total: 5,
    });
    // 5. Deployment rework rate: 1/5 = 20%
    expect(report.metrics.deploymentReworkRate).toMatchObject({
      value: 20,
      percent: 20,
      rework: 1,
      total: 5,
    });
  });

  it('still exports all five metrics with an empty history (null values, 0 samples)', () => {
    const report = computeDoraMetrics({ now: NOW, days: 30, deployments: [] });
    expect(report.allFivePresent).toBe(true);
    expect(report.metricsPresent).toEqual(METRIC_KEYS);
    expect(report.metrics.changeLeadTime.valueHours).toBeNull();
    expect(report.metrics.deploymentFrequency.count).toBe(0);
    expect(report.metrics.failedDeploymentRecoveryTime.sampleSize).toBe(0);
    expect(report.metrics.changeFailureRate.percent).toBeNull();
    expect(report.metrics.deploymentReworkRate.percent).toBeNull();
    expect(report.totals.inWindow).toBe(0);
  });

  it('uses explicit recoveredAt when provided and skips unresolved failures', () => {
    const report = computeDoraMetrics({
      now: NOW,
      days: 30,
      deployments: [
        deployment({
          id: 'f1',
          status: 'failure',
          deployedAt: '2026-12-10T00:00:00.000Z',
          recoveredAt: '2026-12-10T06:00:00.000Z',
        }),
        deployment({
          id: 'f2',
          status: 'failure',
          deployedAt: '2026-12-15T00:00:00.000Z',
        }),
      ],
    });
    expect(report.metrics.failedDeploymentRecoveryTime).toMatchObject({
      valueHours: 6,
      sampleSize: 1,
    });
  });

  it('renders a summary with all five metric labels', () => {
    const report = computeDoraMetrics({
      now: NOW,
      days: 30,
      deployments: [deployment()],
    });
    const md = renderSummaryMarkdown(report);
    expect(md).toContain('Change lead time');
    expect(md).toContain('Deployment frequency');
    expect(md).toContain('Failed deployment recovery time');
    expect(md).toContain('Change fail rate');
    expect(md).toContain('Deployment rework rate');
    expect(md).toContain('dora.dev');
    expect(md).toContain('not a merge gate');
  });

  it('rejects invalid --days and invalid now', () => {
    expect(() =>
      computeDoraMetrics({ now: NOW, days: 0, deployments: [] })
    ).toThrow(/ventana inválida/);
    expect(() =>
      computeDoraMetrics({ now: 'not-a-date', days: 30, deployments: [] })
    ).toThrow(/now/);
  });
});

describe('collectGithubHistory', () => {
  it('fetches production deployments, statuses and commit dates (newest status first)', async () => {
    const calls = [];
    const fetchImpl = async (url) => {
      calls.push(url);
      const json = (body) => ({
        ok: true,
        status: 200,
        json: async () => body,
      });
      if (url.includes('/deployments?environment=production')) {
        return json([
          {
            id: 2,
            sha: 'bbb',
            ref: 'hotfix/fix',
            environment: 'production',
            created_at: '2026-12-17T00:00:00.000Z',
            statuses_url:
              'https://api.github.com/repos/o/r/deployments/2/statuses',
          },
          {
            id: 1,
            sha: 'aaa',
            ref: 'main',
            environment: 'production',
            created_at: '2026-12-16T00:00:00.000Z',
            statuses_url:
              'https://api.github.com/repos/o/r/deployments/1/statuses',
          },
        ]);
      }
      if (url.includes('/deployments/2/statuses')) {
        return json([
          { state: 'failure', created_at: '2026-12-17T01:00:00.000Z' },
        ]);
      }
      if (url.includes('/deployments/1/statuses')) {
        return json([
          { state: 'success', created_at: '2026-12-16T02:00:00.000Z' },
        ]);
      }
      if (url.endsWith('/commits/aaa')) {
        return json({
          commit: { committer: { date: '2026-12-15T00:00:00.000Z' } },
        });
      }
      if (url.endsWith('/commits/bbb')) {
        return json({
          commit: { committer: { date: '2026-12-16T12:00:00.000Z' } },
        });
      }
      throw new Error(`URL inesperada: ${url}`);
    };
    const history = await collectGithubHistory({
      repo: 'o/r',
      token: 't',
      fetchImpl,
    });
    expect(history.deployments).toHaveLength(2);
    expect(history.deployments[0]).toMatchObject({
      id: '2',
      status: 'failed',
      rework: true,
      deployedAt: '2026-12-17T01:00:00.000Z',
      firstCommitAt: '2026-12-16T12:00:00.000Z',
    });
    expect(history.deployments[1]).toMatchObject({
      id: '1',
      status: 'success',
      rework: false,
      deployedAt: '2026-12-16T02:00:00.000Z',
      firstCommitAt: '2026-12-15T00:00:00.000Z',
    });
    expect(calls.some((url) => url.includes('commits/aaa'))).toBe(true);
  });

  it('fails closed on invalid repo, missing token or API error', async () => {
    await expect(
      collectGithubHistory({
        repo: 'bad',
        token: 't',
        fetchImpl: async () => {},
      })
    ).rejects.toThrow(/--repo inválido/);
    await expect(
      collectGithubHistory({
        repo: 'o/r',
        token: '',
        fetchImpl: async () => {},
      })
    ).rejects.toThrow(/token/);
    await expect(
      collectGithubHistory({
        repo: 'o/r',
        token: 't',
        fetchImpl: async () => ({
          ok: false,
          status: 403,
          json: async () => ({}),
        }),
      })
    ).rejects.toThrow(/GitHub API 403/);
  });
});

describe('CLI', () => {
  it('writes JSON + markdown with all five metrics and exits 0', () => {
    const dir = tmpDir();
    const historyPath = path.join(dir, 'deploy-history.json');
    fs.writeFileSync(
      historyPath,
      JSON.stringify({ deployments: [deployment(), deployment({ id: 'd2' })] })
    );
    const jsonPath = path.join(dir, 'out', 'dora-metrics.json');
    const mdPath = path.join(dir, 'out', 'dora-metrics-summary.md');
    execFileSync(process.execPath, [
      CLI,
      '--history',
      historyPath,
      '--now',
      NOW,
      '--days',
      '30',
      '--out-json',
      jsonPath,
      '--out-md',
      mdPath,
    ]);
    const report = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    expect(report.allFivePresent).toBe(true);
    expect(report.metricsPresent).toEqual(METRIC_KEYS);
    expect(fs.readFileSync(mdPath, 'utf8')).toContain('Change lead time');
  });

  it('exits 1 when the deploy history is missing or invalid', () => {
    const dir = tmpDir();
    const missing = path.join(dir, 'missing.json');
    let code = 0;
    try {
      execFileSync(
        process.execPath,
        [
          CLI,
          '--history',
          missing,
          '--out-json',
          path.join(dir, 'a.json'),
          '--out-md',
          path.join(dir, 'a.md'),
        ],
        { stdio: 'pipe' }
      );
    } catch (error) {
      code = error.status;
    }
    expect(code).toBe(1);

    const badPath = path.join(dir, 'bad.json');
    fs.writeFileSync(badPath, JSON.stringify({ nope: 'x' }));
    let badCode = 0;
    try {
      execFileSync(
        process.execPath,
        [
          CLI,
          '--history',
          badPath,
          '--out-json',
          path.join(dir, 'b.json'),
          '--out-md',
          path.join(dir, 'b.md'),
        ],
        { stdio: 'pipe' }
      );
    } catch (error) {
      badCode = error.status;
    }
    expect(badCode).toBe(1);
  });
});

describe('Stage 11 DORA workflow wiring', () => {
  it('runs on schedule + workflow_dispatch, non-blocking, with failure notification', () => {
    expect(workflow.on?.schedule).toEqual([{ cron: '0 5 * * 1' }]);
    expect(workflow.on?.workflow_dispatch).toBeTruthy();
    const job = workflow.jobs['dora-export'];
    expect(job).toBeTruthy();
    expect(job.name).toContain('DORA');
    expect(job['timeout-minutes']).toBeGreaterThan(0);
    expect(job.permissions.contents).toBe('read');
    expect(job.permissions.issues).toBe('write');
    const text = JSON.stringify(job);
    expect(text).toContain('scripts/ci/dora-metrics-export.mjs');
    expect(text).toContain('--github');
    expect(text).toContain('--days');
    expect(text).toContain('dora-metrics-summary.md');
    expect(text).toContain('[dora-metrics]');
    expect(text).toContain('Notify export failure');
    const steps = job.steps;
    const harden = steps.find((step) =>
      String(step.uses ?? '').startsWith('step-security/harden-runner@')
    );
    expect(harden.uses).toMatch(/@[0-9a-f]{40}/);
    const checkout = steps.find((step) =>
      String(step.uses ?? '').startsWith('actions/checkout@')
    );
    expect(checkout.with['persist-credentials']).toBe(false);
    expect(checkout.uses).toMatch(/@[0-9a-f]{40}/);
    const failureStep = steps.find(
      (step) => step.name === 'Notify export failure'
    );
    expect(failureStep.if).toBe('failure()');
    const upload = steps.find((step) =>
      String(step.uses ?? '').startsWith('actions/upload-artifact@')
    );
    expect(upload).toBeTruthy();
    expect(upload.uses).toMatch(/@[0-9a-f]{40}/);
    expect(upload.if).toBe('always()');
    expect(upload.with['retention-days']).toBe(90);
  });

  it('removes the AI/ML/LLM only note from the pipeline doc', () => {
    const doc = fs.readFileSync(
      new URL(
        '../../docs/ci-cd/ci-cd-pipeline-empresarial.md',
        import.meta.url
      ),
      'utf8'
    );
    expect(doc).not.toContain('AI/ML/LLM only');
    expect(doc).toContain('deployment rework rate');
  });
});
