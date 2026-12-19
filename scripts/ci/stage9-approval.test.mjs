import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  ALLOWLIST_ENV,
  evaluateApproval,
  parseAllowlist,
} from './stage9-approval.mjs';

const CLI = fileURLToPath(new URL('./stage9-approval.mjs', import.meta.url));
const approvalWorkflow = parse(
  readFileSync(
    new URL(
      '../../.github/workflows/stage9-approval-gate.yml',
      import.meta.url
    ),
    'utf8'
  )
);
const deploySource = readFileSync(
  new URL('../../.github/workflows/deploy.yml', import.meta.url),
  'utf8'
);
const deploy = parse(deploySource);

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function runCli(args) {
  try {
    const stdout = execFileSync(process.execPath, [CLI, ...args], {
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

describe('parseAllowlist', () => {
  it('parses comma, semicolon and newline separated approvers', () => {
    expect(ALLOWLIST_ENV).toBe('STAGE9_APPROVER_ALLOWLIST');
    expect(parseAllowlist('alice, @Bob; carol\nALICE\n')).toEqual([
      'alice',
      'bob',
      'carol',
    ]);
  });

  it('returns an empty list for missing or empty input', () => {
    expect(parseAllowlist(undefined)).toEqual([]);
    expect(parseAllowlist('')).toEqual([]);
    expect(parseAllowlist('  , ; \n')).toEqual([]);
  });
});

describe('evaluateApproval', () => {
  it('passes for an approver in the allowlist (case-insensitive, optional @)', () => {
    const result = evaluateApproval({
      approver: '@Alice',
      allowlist: 'alice, bob',
      changeRecord: 'CHG-123',
      actor: 'ci-bot',
      repository: 'org/project-one',
      runId: '987',
      ref: 'refs/heads/main',
      now: new Date('2026-12-18T10:00:00.000Z'),
    });
    expect(result.verdict).toBe('PASS');
    expect(result.authorized).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.record).toMatchObject({
      version: 1,
      kind: 'stage9-approval-record',
      verdict: 'PASS',
      status: 'approved',
      approver: 'alice',
      approved: true,
      changeRecord: 'CHG-123',
      actor: 'ci-bot',
      repository: 'org/project-one',
      runId: '987',
      ref: 'refs/heads/main',
      allowlistSize: 2,
      source: 'workflow_dispatch',
      generatedAt: '2026-12-18T10:00:00.000Z',
      errors: [],
    });
  });

  it('fails closed when the approver is not in the allowlist', () => {
    const result = evaluateApproval({
      approver: 'mallory',
      allowlist: 'alice, bob',
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.authorized).toBe(false);
    expect(result.record.status).toBe('rejected');
    expect(result.errors.join(' ')).toContain('no está en la allowlist');
  });

  it('fails closed when the allowlist var is empty or absent', () => {
    const result = evaluateApproval({ approver: 'alice', allowlist: '' });
    expect(result.verdict).toBe('FAIL');
    expect(result.record.status).toBe('rejected');
    expect(result.errors.join(' ')).toContain(
      'allowlist STAGE9_APPROVER_ALLOWLIST vacía o ausente'
    );
  });

  it('fails closed when the approver input is empty', () => {
    const result = evaluateApproval({ approver: '  ', allowlist: 'alice' });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('approver ausente');
  });

  it('accepts an optional change record and records null when omitted', () => {
    const result = evaluateApproval({ approver: 'alice', allowlist: 'alice' });
    expect(result.verdict).toBe('PASS');
    expect(result.record.changeRecord).toBeNull();
  });
});

describe('stage9-approval CLI', () => {
  it('writes a PASS record and exits 0 for an allowed approver', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stage9-approval-'));
    createdDirs.push(dir);
    const outPath = path.join(dir, 'approval-record.json');
    const result = runCli([
      '--approver',
      'alice',
      '--allowlist',
      'alice,bob',
      '--change-record',
      'CHG-9',
      '--out',
      outPath,
    ]);
    expect(result.code).toBe(0);
    const record = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    expect(record.verdict).toBe('PASS');
    expect(record.approver).toBe('alice');
    expect(record.changeRecord).toBe('CHG-9');
  });

  it('writes a FAIL record and exits 1 for a rejected approver', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stage9-approval-'));
    createdDirs.push(dir);
    const outPath = path.join(dir, 'approval-record.json');
    const result = runCli([
      '--approver',
      'mallory',
      '--allowlist',
      'alice,bob',
      '--out',
      outPath,
    ]);
    expect(result.code).toBe(1);
    const record = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    expect(record.verdict).toBe('FAIL');
    expect(record.status).toBe('rejected');
    expect(record.errors.join(' ')).toContain('no está en la allowlist');
  });

  it('fails closed when the allowlist is missing', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stage9-approval-'));
    createdDirs.push(dir);
    const outPath = path.join(dir, 'approval-record.json');
    const result = runCli(['--approver', 'alice', '--out', outPath]);
    expect(result.code).toBe(1);
    const record = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    expect(record.verdict).toBe('FAIL');
    expect(record.errors.join(' ')).toContain('allowlist');
  });
});

describe('stage9 approval workflow wiring', () => {
  it('runs via workflow_dispatch with approver and change_record inputs', () => {
    const dispatch = approvalWorkflow.on.workflow_dispatch;
    expect(dispatch).toBeTruthy();
    expect(dispatch.inputs.approver.required).toBe(true);
    expect(dispatch.inputs.change_record.required).toBe(false);
  });

  it('validates the approver against vars.STAGE9_APPROVER_ALLOWLIST (fail-closed)', () => {
    const job = approvalWorkflow.jobs['stage9-approval'];
    expect(job).toBeTruthy();
    expect(job.environment).toBeUndefined();
    const text = JSON.stringify(job);
    expect(text).toContain('scripts/ci/stage9-approval.mjs');
    expect(text).toContain('vars.STAGE9_APPROVER_ALLOWLIST');
    expect(text).not.toContain('TODO');
    expect(text).toContain('--allowlist');
  });

  it('uploads the approval record artifact with 90-day retention', () => {
    const job = approvalWorkflow.jobs['stage9-approval'];
    const upload = job.steps.find((step) =>
      String(step.with?.name ?? '').includes('evidence-stage9-approval-')
    );
    expect(upload).toBeTruthy();
    expect(String(upload.uses)).toContain('actions/upload-artifact@');
    expect(String(upload.uses)).toMatch(/@[0-9a-f]{40}/);
    expect(upload.if).toBe('always()');
    expect(upload.with['retention-days']).toBe(90);
    expect(upload.with.path).toBe('stage9-approval');
  });

  it('keeps environment: production commented out in deploy.yml (no active environment)', () => {
    expect(deploy.jobs['deploy-production'].environment).toBeUndefined();
    expect(deploySource).toMatch(/^\s*# environment: production/m);
  });
});
