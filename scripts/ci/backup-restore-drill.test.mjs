import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_POLICY_PATH,
  REPORT_KIND,
  evaluateDrill,
  validatePolicy,
} from './backup-restore-drill.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'scripts', 'ci', 'backup-restore-drill.mjs');
const POLICY_PATH = path.join(ROOT, DEFAULT_POLICY_PATH);
const POLICY = JSON.parse(fs.readFileSync(POLICY_PATH, 'utf8'));
const WORKFLOW_TEXT = fs.readFileSync(
  path.join(ROOT, '.github', 'workflows', 'backup-restore-drill.yml'),
  'utf8'
);
const WORKFLOW = parse(WORKFLOW_TEXT);
const NOW = new Date('2026-12-20T12:00:00Z');

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs)
    fs.rmSync(dir, { recursive: true, force: true });
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-drill-'));
  createdDirs.push(dir);
  return dir;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function drillFixture(overrides = {}) {
  return {
    drillId: 'backup-restore-1',
    environment: 'staging',
    ephemeralIdentifier: 'project-one-restore-drill-1',
    snapshotIdentifier: 'rds:project-one-staging-2026-12-20',
    snapshotAt: '2026-12-20T08:55:00Z',
    startedAt: '2026-12-20T09:00:00Z',
    restoreStartedAt: '2026-12-20T09:01:00Z',
    restoreCompletedAt: '2026-12-20T09:30:00Z',
    verifiedAt: '2026-12-20T09:35:00Z',
    tornDownAt: '2026-12-20T09:45:00Z',
    ...overrides,
  };
}

describe('RPO/RTO declaration (task 1.1)', () => {
  it('declares RPO/RTO for critical data in the policy', () => {
    expect(validatePolicy(POLICY)).toEqual([]);
    expect(POLICY.owner).toBe('platform-team');
    expect(POLICY.criticalData.length).toBeGreaterThan(0);
    const target = POLICY.criticalData[0];
    expect(target.name).toBe('postgresql-primary');
    expect(target.rpoMinutes).toBeGreaterThan(0);
    expect(target.rtoMinutes).toBeGreaterThan(0);
    expect(target.rpoMinutes).toBeLessThanOrEqual(target.rtoMinutes);
  });

  it('rejects a policy without owner, cadence, RPO/RTO or cost note', () => {
    const cases = [
      [(p) => (p.owner = ''), /owner/],
      [(p) => (p.cadence = 'weekly'), /cadence/],
      [(p) => (p.defaultRpoMinutes = 0), /defaultRpoMinutes/],
      [(p) => delete p.defaultRtoMinutes, /defaultRtoMinutes/],
      [(p) => (p.criticalData = []), /criticalData/],
      [(p) => (p.criticalData[0].rpoMinutes = -1), /rpoMinutes/],
      [(p) => delete p.criticalData[0].rtoMinutes, /rtoMinutes/],
      [(p) => (p.criticalData[0].name = ''), /name/],
      [(p) => (p.costNote = ''), /costNote/],
    ];
    for (const [mutate, expected] of cases) {
      const policy = clone(POLICY);
      mutate(policy);
      expect(validatePolicy(policy).join(' ')).toMatch(expected);
    }
    expect(validatePolicy(null).join(' ')).toMatch(/object/);
  });
});

describe('drill cadence and cost (task 1.2)', () => {
  it('declares monthly cadence and ephemeral teardown cost note', () => {
    expect(POLICY.cadence).toBe('monthly');
    expect(POLICY.drillDayOfMonth).toBe(1);
    expect(POLICY.costNote).toMatch(/efimera|ephemeral/i);
    expect(POLICY.costNote).toMatch(/destruye|teardown/i);
    expect(POLICY.drillMaxDurationMinutes).toBeGreaterThan(0);
  });
});

describe('restore drill evaluation and RTO measurement (task 1.3)', () => {
  it('passes a drill within RPO/RTO with teardown and records RTO', () => {
    const result = evaluateDrill({
      drill: drillFixture(),
      policy: POLICY,
      now: NOW,
    });
    expect(result.kind).toBe(REPORT_KIND);
    expect(result.verdict).toBe('PASS');
    expect(result.gap).toBe('ADVISORY');
    expect(result.errors).toEqual([]);
    expect(result.measured).toEqual({ rtoMinutes: 35, rpoMinutes: 5 });
    expect(result.checks).toMatchObject({
      dates: true,
      rto: true,
      rpo: true,
      teardown: true,
      costBudget: true,
    });
    expect(result.policy).toMatchObject({
      owner: 'platform-team',
      cadence: 'monthly',
      rpoMinutes: POLICY.criticalData[0].rpoMinutes,
      rtoMinutes: POLICY.criticalData[0].rtoMinutes,
    });
  });

  it('fails when RTO is exceeded', () => {
    const result = evaluateDrill({
      drill: drillFixture({ verifiedAt: '2026-12-20T11:30:00Z' }),
      policy: POLICY,
      now: NOW,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.checks.rto).toBe(false);
    expect(result.errors.join(' ')).toMatch(/RTO exceeded/);
  });

  it('fails when the snapshot is older than RPO', () => {
    const result = evaluateDrill({
      drill: drillFixture({ snapshotAt: '2026-12-20T08:30:00Z' }),
      policy: POLICY,
      now: NOW,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.checks.rpo).toBe(false);
    expect(result.errors.join(' ')).toMatch(/RPO exceeded/);
  });

  it('fails when teardown is missing, out of order, or slow (cost budget)', () => {
    const missing = evaluateDrill({
      drill: drillFixture({ tornDownAt: '' }),
      policy: POLICY,
      now: NOW,
    });
    expect(missing.verdict).toBe('FAIL');
    expect(missing.errors.join(' ')).toMatch(/tornDownAt/);

    const outOfOrder = evaluateDrill({
      drill: drillFixture({ tornDownAt: '2026-12-20T09:30:00Z' }),
      policy: POLICY,
      now: NOW,
    });
    expect(outOfOrder.verdict).toBe('FAIL');
    expect(outOfOrder.checks.teardown).toBe(false);
    expect(outOfOrder.errors.join(' ')).toMatch(/teardown/);

    const slow = evaluateDrill({
      drill: drillFixture({ tornDownAt: '2026-12-20T14:00:00Z' }),
      policy: POLICY,
      now: new Date('2026-12-20T15:00:00Z'),
    });
    expect(slow.verdict).toBe('FAIL');
    expect(slow.errors.join(' ')).toMatch(/cost too high/);
  });

  it('fails on missing fields, bad environment, and invalid dates', () => {
    for (const [overrides, expected] of [
      [{ drillId: '' }, /drillId/],
      [{ environment: 'production' }, /environment/],
      [{ ephemeralIdentifier: '' }, /ephemeralIdentifier/],
      [{ startedAt: 'bad' }, /startedAt/],
      [{ restoreStartedAt: '2026-12-20T08:00:00Z' }, /restoreStartedAt/],
      [{ restoreCompletedAt: '2026-12-20T08:00:00Z' }, /restoreCompletedAt/],
      [{ verifiedAt: '2026-12-20T09:00:00Z' }, /verifiedAt/],
      [{ startedAt: '2026-12-21T00:00:00Z' }, /future/],
      [{ snapshotAt: '2026-12-20T09:10:00Z' }, /snapshotAt/],
      [{ snapshotAt: '2026-12-20T03:00:00Z' }, /RPO exceeded/],
    ]) {
      const result = evaluateDrill({
        drill: drillFixture(overrides),
        policy: POLICY,
        now: NOW,
      });
      expect(result.verdict).toBe('FAIL');
      expect(result.errors.join(' ')).toMatch(expected);
    }
    expect(
      evaluateDrill({ drill: null, policy: POLICY, now: NOW }).verdict
    ).toBe('FAIL');
    expect(
      evaluateDrill({ drill: drillFixture(), policy: {}, now: NOW }).verdict
    ).toBe('FAIL');
    expect(
      evaluateDrill({ drill: drillFixture(), policy: POLICY, now: 'bad' })
        .verdict
    ).toBe('FAIL');
  });
});

describe('evidence and CLI (task 1.4)', () => {
  function runCli(args) {
    try {
      return {
        status: 0,
        stdout: execFileSync(process.execPath, [CLI, ...args], {
          cwd: ROOT,
          encoding: 'utf8',
        }),
      };
    } catch (error) {
      return {
        status: error.status,
        stdout: String(error.stdout || ''),
        stderr: String(error.stderr || ''),
      };
    }
  }

  it('measure writes dated evidence artifact with measured RTO/RPO', () => {
    const dir = tmpDir();
    const drillPath = path.join(dir, 'drill.json');
    fs.writeFileSync(drillPath, JSON.stringify(drillFixture()));
    const out = path.join(dir, 'evidence.json');
    const result = runCli([
      'measure',
      '--drill',
      drillPath,
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PASS/);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.generatedAt).toBe(NOW.toISOString());
    expect(report.measured).toEqual({ rtoMinutes: 35, rpoMinutes: 5 });
    expect(report.drillId).toBe('backup-restore-1');
  });

  it('measure exits 1 on FAIL and 2 on bad args/files', () => {
    const dir = tmpDir();
    const drillPath = path.join(dir, 'drill.json');
    fs.writeFileSync(
      drillPath,
      JSON.stringify(drillFixture({ verifiedAt: '2026-12-20T11:50:00Z' }))
    );
    expect(
      runCli(['measure', '--drill', drillPath, '--now', NOW.toISOString()])
        .status
    ).toBe(1);
    expect(
      runCli(['measure', '--drill', path.join(dir, 'missing.json')]).status
    ).toBe(2);
    expect(runCli(['measure']).status).toBe(2);
    expect(
      runCli(['measure', '--drill', drillPath, '--now', 'bad']).status
    ).toBe(2);
    expect(
      runCli([
        'measure',
        '--drill',
        drillPath,
        '--policy',
        path.join(dir, 'missing.json'),
      ]).status
    ).toBe(2);
    expect(runCli(['unknown']).status).toBe(2);
  });

  it('policy command validates the declaration', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'policy.json');
    let result = runCli(['policy', '--out', out]);
    expect(result.status).toBe(0);
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).verdict).toBe('PASS');

    const badPolicy = clone(POLICY);
    badPolicy.cadence = 'daily';
    const badPath = path.join(dir, 'bad-policy.json');
    fs.writeFileSync(badPath, JSON.stringify(badPolicy));
    result = runCli(['policy', '--policy', badPath, '--out', out]);
    expect(result.status).toBe(1);
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).verdict).toBe('FAIL');
  });
});

describe('workflow wiring', () => {
  it('runs monthly (day 1) with manual dispatch and the enable gate', () => {
    expect(WORKFLOW.on.schedule[0].cron).toBe('0 4 1 * *');
    expect(Object.keys(WORKFLOW.on)).toContain('workflow_dispatch');
    const job = WORKFLOW.jobs['backup-restore-drill'];
    expect(job).toBeTruthy();
    expect(job.if).toBe("vars.BACKUP_RESTORE_DRILL_ENABLED == 'true'");
    expect(job.permissions).toMatchObject({
      contents: 'read',
      'id-token': 'write',
    });
  });

  it('restores snapshot to ephemeral instance, measures RTO, tears down, uploads evidence', () => {
    const job = WORKFLOW.jobs['backup-restore-drill'];
    const steps = job.steps;
    expect(
      steps.some((s) =>
        s.uses?.startsWith('aws-actions/configure-aws-credentials@')
      )
    ).toBe(true);
    const runText = steps.map((s) => String(s.run || '')).join('\n');
    expect(runText).toMatch(/describe-db-snapshots/);
    expect(runText).toMatch(/restore-db-instance-from-db-snapshot/);
    expect(runText).toMatch(/wait db-instance-available/);
    expect(runText).toMatch(/delete-db-instance/);
    expect(runText).toMatch(/wait db-instance-deleted/);
    expect(runText).toMatch(/skip-final-snapshot/);
    expect(runText).toMatch(/trap cleanup EXIT/);
    expect(runText).toMatch(/backup-restore-drill\.mjs measure/);
    expect(
      steps.some(
        (s) =>
          s.uses?.startsWith('actions/upload-artifact@') &&
          String(s.with?.name || '').includes(
            'evidence-backup-restore-drill-${{ github.run_id }}'
          )
      )
    ).toBe(true);
    expect(WORKFLOW_TEXT).toMatch(/ADVISORY/);
    expect(WORKFLOW_TEXT).toMatch(/gap/i);
  });
});

describe('documentation and docs traceability', () => {
  it('documents RPO/RTO, monthly cadence, gap, and marks the pipeline box as existing', () => {
    const doc = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'stage11-backup-restore-drill.md'),
      'utf8'
    );
    expect(doc).toMatch(/RPO/);
    expect(doc).toMatch(/RTO/);
    expect(doc).toMatch(/monthly|mensual/i);
    expect(doc).toMatch(/gap/i);
    expect(doc).toMatch(/RTO measurement|medir RTO|mide RTO/i);
    const pipeline = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
      'utf8'
    );
    expect(pipeline).toMatch(
      /cd-stage11-backup-restore-drill \[ADVISORY, gap\] \(exists\)/
    );
  });
});
