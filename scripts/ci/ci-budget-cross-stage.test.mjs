import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';
import {
  CROSS_STAGE_JOBS,
  WORKFLOWS_DIR,
  crossStageEntries,
  evaluateCrossStageBudget,
  parseCronRunsPerMonth,
  runBudgetGuard,
} from './ci-budget-guard.mjs';
import { budgetEntry } from './digest-rescan.mjs';

describe('CROSS_STAGE_JOBS table', () => {
  it('covers the five scheduled jobs (soak, synthetic, prowler, rescan, mutation)', () => {
    const names = CROSS_STAGE_JOBS.map((job) => job.name).sort();
    expect(names).toEqual([
      'coverage-mutation-nightly',
      'prowler-scheduled',
      'soak-performance',
      'synthetic-monitoring',
      'trivy-digest-daily',
    ]);
  });

  it('rescan entry matches the digest-rescan budgetEntry (single source of truth)', () => {
    const rescan = CROSS_STAGE_JOBS.find(
      (job) => job.name === 'trivy-digest-daily'
    );
    const expected = budgetEntry();
    expect(rescan.minutesPerRun).toBe(expected.minutesPerRun);
    expect(rescan.cron).toBe(expected.cron);
  });

  it('every entry carries workflow, cron, timeout and jobs-per-run metadata', () => {
    for (const job of CROSS_STAGE_JOBS) {
      expect(job.workflow, job.name).toMatch(
        /^\.github\/workflows\/[\w-]+\.yml$/
      );
      expect(job.cron, job.name).toMatch(/^\S+ \S+ \S+ \S+ \S+$/);
      expect(job.timeoutMinutes, job.name).toBeGreaterThan(0);
      expect(job.jobsPerRun, job.name).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('parseCronRunsPerMonth', () => {
  it('daily cron runs 30 times per month', () => {
    expect(parseCronRunsPerMonth('0 3 * * *')).toBe(30);
  });

  it('weekly cron runs 4 times per month (30/7 rounded down)', () => {
    expect(parseCronRunsPerMonth('0 3 * * 0')).toBe(4);
  });

  it('every-6-hours cron runs 120 times per month', () => {
    expect(parseCronRunsPerMonth('0 */6 * * *')).toBe(120);
  });

  it('rejects an invalid cron', () => {
    expect(() => parseCronRunsPerMonth('not a cron')).toThrow();
  });
});

describe('crossStageEntries', () => {
  const writeWorkflows = (files) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cross-stage-'));
    for (const [name, content] of Object.entries(files)) {
      fs.writeFileSync(path.join(dir, name), content);
    }
    return dir;
  };

  it('derives cron and timeout from the workflow files on disk', () => {
    const dir = writeWorkflows({
      'sample-job.yml': [
        'name: sample',
        'on:',
        '  schedule:',
        '    - cron: "15 3 * * *"',
        'jobs:',
        '  sample:',
        '    timeout-minutes: 42',
        '    runs-on: ubuntu-latest',
        '',
      ].join('\n'),
    });

    const entries = crossStageEntries(dir, [
      {
        name: 'sample-job',
        workflow: '.github/workflows/sample-job.yml',
        cron: '0 3 * * *',
        timeoutMinutes: 10,
        jobsPerRun: 1,
      },
    ]);
    expect(entries).toHaveLength(1);
    expect(entries[0].cron).toBe('15 3 * * *');
    expect(entries[0].timeoutMinutes).toBe(42);
    expect(entries[0].minutesPerRun).toBe(42);
    expect(entries[0].runsPerMonth).toBe(30);
    expect(entries[0].monthlyMinutes).toBe(1260);
  });

  it('fails closed when a listed workflow file is missing', () => {
    const dir = writeWorkflows({});
    expect(() =>
      crossStageEntries(dir, [
        {
          name: 'ghost',
          workflow: '.github/workflows/ghost.yml',
          cron: '0 3 * * *',
          timeoutMinutes: 10,
          jobsPerRun: 1,
        },
      ])
    ).toThrow(/ghost\.yml/);
  });
});

describe('evaluateCrossStageBudget', () => {
  const entry = (name, monthlyMinutes) => ({
    name,
    workflow: `.github/workflows/${name}.yml`,
    cron: '0 3 * * *',
    timeoutMinutes: 10,
    jobsPerRun: 1,
    minutesPerRun: 10,
    runsPerMonth: 30,
    monthlyMinutes,
  });

  it('passes when the cross-stage total is within the limit', () => {
    const result = evaluateCrossStageBudget(
      [entry('a', 600), entry('b', 600), entry('c', 600)],
      2000
    );
    expect(result.ok).toBe(true);
    expect(result.total).toBe(1800);
    expect(result.limit).toBe(2000);
    expect(result.jobs).toHaveLength(3);
  });

  it('fails closed when the cross-stage total exceeds the limit', () => {
    const result = evaluateCrossStageBudget(
      [entry('a', 1000), entry('b', 1000), entry('c', 500)],
      2000
    );
    expect(result.ok).toBe(false);
    expect(result.total).toBe(2500);
    expect(result.exceededBy).toBe(500);
  });

  it('fails closed on an empty job list (nothing to account for is a misconfiguration)', () => {
    expect(evaluateCrossStageBudget([], 2000).ok).toBe(false);
  });
});

describe('runBudgetGuard + cross-stage', () => {
  const overLimit = [
    {
      name: 'big-job',
      workflow: '.github/workflows/big-job.yml',
      monthlyMinutes: 9999,
    },
  ];
  const withinLimit = [
    {
      name: 'small-job',
      workflow: '.github/workflows/small-job.yml',
      monthlyMinutes: 100,
    },
  ];

  it('fails closed when a private repo exceeds the cross-stage limit', async () => {
    const result = await runBudgetGuard({
      env: { REPO_VISIBILITY: 'private', USAGE_MINUTES: '0' },
      crossStage: overLimit,
    });
    expect(result.ok).toBe(false);
    expect(result.crossStage.ok).toBe(false);
    expect(result.detail).toMatch(/cross-stage excedido/i);
  });

  it('passes a private repo when the cross-stage total is within the limit', async () => {
    const result = await runBudgetGuard({
      env: { REPO_VISIBILITY: 'private', USAGE_MINUTES: '0' },
      crossStage: withinLimit,
    });
    expect(result.ok).toBe(true);
    expect(result.crossStage.ok).toBe(true);
  });

  it('keeps a public repo green and reports cross-stage as advisory (free runners)', async () => {
    const result = await runBudgetGuard({
      env: { REPO_VISIBILITY: 'public' },
      crossStage: overLimit,
    });
    expect(result.ok).toBe(true);
    expect(result.crossStage.ok).toBe(false);
    expect(result.detail).toMatch(/informativo/);
  });
});

describe('real repository cross-stage budget (task 2.1)', () => {
  it('derives the five scheduled workflows and fails closed on exceed', async () => {
    const entries = crossStageEntries(WORKFLOWS_DIR);
    expect(entries.map((entry) => entry.name).sort()).toEqual([
      'coverage-mutation-nightly',
      'prowler-scheduled',
      'soak-performance',
      'synthetic-monitoring',
      'trivy-digest-daily',
    ]);
    const monthly = Object.fromEntries(
      entries.map((entry) => [entry.name, entry.monthlyMinutes])
    );
    expect(monthly).toEqual({
      'soak-performance': 1460,
      'synthetic-monitoring': 1800,
      'prowler-scheduled': 120,
      'trivy-digest-daily': 150,
      'coverage-mutation-nightly': 9000,
    });

    const evaluation = evaluateCrossStageBudget(entries);
    expect(evaluation.total).toBe(12530);
    expect(evaluation.limit).toBe(2000);
    expect(evaluation.exceededBy).toBe(10530);
    expect(evaluation.ok).toBe(false);

    const privateResult = await runBudgetGuard({
      env: { REPO_VISIBILITY: 'private', USAGE_MINUTES: '0' },
      crossStage: entries,
    });
    expect(privateResult.ok).toBe(false);
    expect(privateResult.detail).toMatch(/cross-stage excedido/i);

    const publicResult = await runBudgetGuard({
      env: { REPO_VISIBILITY: 'public' },
      crossStage: entries,
    });
    expect(publicResult.ok).toBe(true);
    expect(publicResult.crossStage.ok).toBe(false);
    expect(publicResult.detail).toMatch(/informativo/);
  });
});
