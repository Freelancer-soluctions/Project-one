import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  ALERT_KIND,
  AUDIT_KIND,
  DEFAULT_INVENTORY_PATH,
  PIPELINE_MARK,
  REQUIRED_CLASSES,
  VERIFY_KIND,
  auditCiCredentials,
  auditSecretRotation,
  auditSecrets,
  evaluateTasksAfterRotation,
  resolveLastRotation,
  validateInventory,
  verifySecretRotationAudit,
} from './secret-rotation-audit.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'scripts', 'ci', 'secret-rotation-audit.mjs');
const INVENTORY_PATH = path.join(ROOT, DEFAULT_INVENTORY_PATH);
const FIXTURE_PATH = path.join(
  ROOT,
  'config',
  'secret-rotation.sample-staging-input.json'
);
const WORKFLOW_PATH = path.join(
  ROOT,
  '.github',
  'workflows',
  'secret-rotation-audit.yml'
);
const INVENTORY = JSON.parse(fs.readFileSync(INVENTORY_PATH, 'utf8'));
const FIXTURE = JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8'));
const WORKFLOW_TEXT = fs.readFileSync(WORKFLOW_PATH, 'utf8');
const WORKFLOW = parse(WORKFLOW_TEXT);
const NOW = new Date('2026-12-21T12:00:00Z');

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'secret-rotation-'));
  createdDirs.push(dir);
  return dir;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function auditWith(overrides = {}, options = {}) {
  return auditSecretRotation({
    inventory: options.inventory || INVENTORY,
    input: { ...clone(FIXTURE), ...overrides },
    now: options.now || NOW,
    environment: options.environment,
    approveForceProduction: options.approveForceProduction,
    root: ROOT,
  });
}

describe('secret inventory (task 1.1)', () => {
  it('defines DB, third-party token and deploy credential classes with max age and expiry alert', () => {
    for (const cls of REQUIRED_CLASSES) {
      expect(INVENTORY.classes[cls]).toBeTruthy();
      expect(INVENTORY.classes[cls].maxAgeDays).toBeGreaterThan(0);
      expect(INVENTORY.classes[cls].expiryAlert.enabled).toBe(true);
      expect(
        INVENTORY.classes[cls].expiryAlert.windowDaysBefore
      ).toBeGreaterThan(0);
    }
    expect(INVENTORY.classes.database.label).toMatch(/DB/);
    expect(INVENTORY.classes.thirdPartyTokens.label).toMatch(/third-party/);
    expect(INVENTORY.classes.deployCredentials.label).toMatch(/deploy/);
  });

  it('lists secrets with class, max age, last rotation and expiry alert', () => {
    expect(INVENTORY.secrets.length).toBeGreaterThan(0);
    for (const secret of INVENTORY.secrets) {
      expect(REQUIRED_CLASSES).toContain(secret.class);
      expect(secret.maxAgeDays).toBeGreaterThan(0);
      expect(Number.isNaN(Date.parse(secret.lastRotatedAt))).toBe(false);
      expect(secret.expiryAlert.enabled).toBe(true);
      expect(secret.expiryAlert.windowDaysBefore).toBeGreaterThan(0);
      expect(secret.expiryAlert.channel).toBeTruthy();
    }
    expect(INVENTORY.expiryAlert.enabled).toBe(true);
    expect(INVENTORY.expiryAlert.channel).toBeTruthy();
  });

  it('validates the shipped inventory without errors', () => {
    expect(validateInventory(INVENTORY)).toEqual([]);
  });

  it('fails when a required class or secret field is missing', () => {
    const missingClass = clone(INVENTORY);
    delete missingClass.classes.deployCredentials;
    expect(validateInventory(missingClass).join(' ')).toMatch(
      /deployCredentials/
    );
    const badSecret = clone(INVENTORY);
    delete badSecret.secrets[0].maxAgeDays;
    expect(validateInventory(badSecret).join(' ')).toMatch(/maxAgeDays/);
    const noAlert = clone(INVENTORY);
    delete noAlert.secrets[0].expiryAlert;
    expect(validateInventory(noAlert).join(' ')).toMatch(/expiryAlert/);
    const maxTooHigh = clone(INVENTORY);
    maxTooHigh.secrets.find((s) => s.class === 'database').maxAgeDays = 999;
    expect(validateInventory(maxTooHigh).join(' ')).toMatch(/class max/);
  });
});

describe('rotation date source (ADR-003)', () => {
  it('uses Secrets Manager/SSM metadata when available and inventory fallback otherwise', () => {
    const secret = INVENTORY.secrets.find(
      (s) => s.id === 'staging/DATABASE_URL'
    );
    expect(
      resolveLastRotation(secret, {
        'staging/DATABASE_URL': {
          lastRotatedAt: '2026-12-10T00:00:00Z',
          source: 'secrets-manager',
        },
      })
    ).toEqual({
      lastRotatedAt: '2026-12-10T00:00:00Z',
      source: 'secrets-manager',
    });
    expect(resolveLastRotation(secret, {})).toEqual({
      lastRotatedAt: secret.lastRotatedAt,
      source: 'manual',
    });
    expect(resolveLastRotation(secret, { 'staging/DATABASE_URL': {} })).toEqual(
      {
        lastRotatedAt: secret.lastRotatedAt,
        source: 'manual',
      }
    );
  });
});

describe('staging audit (tasks 1.2, 2.3)', () => {
  it('passes with the sample staging fixture (tasks started after last rotation)', () => {
    const report = auditWith();
    expect(report.kind).toBe(AUDIT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.checks.tasksAfterRotation).toBe(true);
    expect(report.checks.ciCredentials).toBe(true);
    expect(report.latestRotationAt).toBe('2026-12-10T00:00:00.000Z');
    expect(report.forceNewDeployment).toBe(false);
    expect(report.errors).toEqual([]);
  });

  it('does not leak state between repeated audits', () => {
    const first = auditWith();
    const second = auditWith();
    expect(second.secrets.length).toBe(first.secrets.length);
    const secretsAudit = auditSecrets({
      inventory: INVENTORY,
      metadata: {},
      environment: 'staging',
      now: NOW,
    });
    expect(secretsAudit.results.length).toBe(first.secrets.length);
  });

  it('flags stale tasks in staging and forces a new deployment (tasks 1.2, 1.3)', () => {
    const report = auditWith({
      tasks: [
        {
          ...clone(FIXTURE.tasks[0]),
          startedAt: '2026-12-09T23:59:59Z',
        },
      ],
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.checks.tasksAfterRotation).toBe(false);
    expect(report.tasks.stale).toHaveLength(1);
    expect(report.forceNewDeployment).toBe(true);
    expect(report.requiresApproval).toBe(false);
    expect(report.alerts.some((a) => a.type === 'stale-tasks')).toBe(true);
  });

  it('treats a task started exactly at the last rotation time as stale (strict ADR-002)', () => {
    const report = auditWith({
      tasks: [
        {
          ...clone(FIXTURE.tasks[0]),
          startedAt: '2026-12-10T00:00:00Z',
        },
      ],
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.tasks.stale).toHaveLength(1);
    expect(report.forceNewDeployment).toBe(true);
  });

  it('fails closed when no running tasks are returned', () => {
    const report = auditWith({ tasks: [] });
    expect(report.verdict).toBe('FAIL');
    expect(report.checks.tasksAfterRotation).toBe(false);
    expect(report.errors.join(' ')).toMatch(/non-empty/);
  });

  it('fails closed when a task has no valid startedAt', () => {
    const result = evaluateTasksAfterRotation({
      tasks: [{ taskArn: 'arn:1', startedAt: 'not-a-date' }],
      latestRotationAt: '2026-12-10T00:00:00Z',
    });
    expect(result.errors.join(' ')).toMatch(/startedAt/);
  });
});

describe('production force deployment approval', () => {
  const productionInput = {
    environment: 'production',
    tasks: [
      {
        ...clone(FIXTURE.tasks[0]),
        startedAt: '2026-12-04T00:00:00Z',
      },
    ],
  };

  it('does not force automatically in production without approval', () => {
    const report = auditWith(productionInput, { environment: 'production' });
    expect(report.verdict).toBe('FAIL');
    expect(report.requiresApproval).toBe(true);
    expect(report.forceNewDeployment).toBe(false);
    expect(
      report.alerts.some((a) => a.type === 'force-redeploy-approval')
    ).toBe(true);
  });

  it('forces after approval in production', () => {
    const report = auditWith(productionInput, {
      environment: 'production',
      approveForceProduction: true,
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.requiresApproval).toBe(false);
    expect(report.forceNewDeployment).toBe(true);
  });
});

describe('expiry alerts (task 1.1)', () => {
  it('emits an expiry alert inside the window without failing before expiry', () => {
    const inventory = clone(INVENTORY);
    const sonar = inventory.secrets.find((s) => s.id === 'SONAR_TOKEN');
    sonar.lastRotatedAt = '2026-10-01T00:00:00Z';
    const report = auditWith({}, { inventory });
    expect(report.verdict).toBe('PASS');
    expect(report.checks.secretsNotExpired).toBe(true);
    const alert = report.expiryAlerts.find((a) => a.secret === 'SONAR_TOKEN');
    expect(alert).toBeTruthy();
    expect(alert.kind).toBe(ALERT_KIND);
    expect(alert.expired).toBe(false);
    expect(alert.channel).toBe('MONITORING');
    expect(alert.daysUntilExpiry).toBeLessThanOrEqual(14);
  });

  it('fails when a secret is past its max age and emits an expired alert', () => {
    const inventory = clone(INVENTORY);
    const sonar = inventory.secrets.find((s) => s.id === 'SONAR_TOKEN');
    sonar.lastRotatedAt = '2026-09-01T00:00:00Z';
    const report = auditWith({}, { inventory });
    expect(report.verdict).toBe('FAIL');
    expect(report.checks.secretsNotExpired).toBe(false);
    const alert = report.expiryAlerts.find((a) => a.secret === 'SONAR_TOKEN');
    expect(alert).toBeTruthy();
    expect(alert.expired).toBe(true);
    expect(report.errors.join(' ')).toMatch(/expired/);
  });

  it('does not emit an expiry alert outside the window', () => {
    const report = auditWith();
    expect(report.expiryAlerts).toEqual([]);
  });
});

describe('CI credentials audit (task 1.4)', () => {
  it('finds no long-lived credentials in the repository workflows and confirms OIDC', () => {
    const result = auditCiCredentials({ root: ROOT });
    expect(result.findings).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.oidcProvider).toBe(true);
    expect(result.oidcSteps).toBeGreaterThan(0);
    expect(result.workflowsScanned).toBeGreaterThan(0);
  });

  it('detects long-lived AWS secret references and static key inputs', () => {
    const withSecret = auditCiCredentials({
      root: ROOT,
      overrides: {
        '.github/workflows/deploy.yml':
          'env:\n  AWS_ACCESS_KEY_ID: ${{ secrets.AWS_ACCESS_KEY_ID }}\n',
      },
    });
    expect(withSecret.ok).toBe(false);
    expect(withSecret.findings.join(' ')).toMatch(/long-lived/);

    const withStaticKey = auditCiCredentials({
      root: ROOT,
      overrides: {
        '.github/workflows/deploy.yml':
          'name: x\non: workflow_dispatch\njobs:\n  j:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: aws-actions/configure-aws-credentials@e1253824e5c10ff9df46874f81ed3ec929e19cfd\n        with:\n          aws-access-key-id: AKIAIOSFODNN7EXAMPLE\n          aws-secret-access-key: secret\n',
      },
    });
    expect(withStaticKey.ok).toBe(false);
    expect(withStaticKey.findings.join(' ')).toMatch(/static aws access key/);
  });

  it('requires OIDC role-to-assume for configure-aws-credentials steps', () => {
    const result = auditCiCredentials({
      root: ROOT,
      overrides: {
        '.github/workflows/secret-rotation-audit.yml':
          'name: x\non: workflow_dispatch\njobs:\n  j:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: aws-actions/configure-aws-credentials@e1253824e5c10ff9df46874f81ed3ec929e19cfd\n        with:\n          aws-region: us-east-1\n',
      },
    });
    expect(result.ok).toBe(false);
    expect(result.findings.join(' ')).toMatch(/role-to-assume/);
  });

  it('allows local test literals for AWS_ACCESS_KEY_ID used with emulated stacks', () => {
    const result = auditCiCredentials({
      root: ROOT,
      overrides: {
        '.github/workflows/deploy.yml':
          'env:\n  AWS_ACCESS_KEY_ID: test\n  AWS_SECRET_ACCESS_KEY: test\n',
      },
    });
    expect(result.ok).toBe(true);
  });
});

describe('workflow and docs verification (tasks 2.1, 2.2)', () => {
  it('gates the separate workflow and excludes it from deploy.yml', () => {
    const job = WORKFLOW.jobs['secret-rotation-audit'];
    expect(job).toBeTruthy();
    expect(job.if).toBe("vars.SECRET_ROTATION_AUDIT_ENABLED == 'true'");
    expect(job.permissions['id-token']).toBe('write');
    const uses = job.steps.map((step) => String(step.uses || ''));
    expect(uses.some((u) => u.includes('step-security/harden-runner'))).toBe(
      true
    );
    expect(
      uses.some((u) => u.startsWith('aws-actions/configure-aws-credentials@'))
    ).toBe(true);
    const upload = job.steps.find(
      (step) =>
        String(step.uses || '').startsWith('actions/upload-artifact@') &&
        String(step.with?.name || '').includes(
          'evidence-secret-rotation-audit-'
        )
    );
    expect(upload.if).toBe('always()');
    expect(upload.with['retention-days']).toBe(90);
    const deployText = fs.readFileSync(
      path.join(ROOT, '.github', 'workflows', 'deploy.yml'),
      'utf8'
    );
    expect(deployText).not.toMatch(/^ {2}cd-stage11-secret-rotation-audit:/m);
  });

  it('passes verify against the repository assets', () => {
    const report = verifySecretRotationAudit({
      inventory: INVENTORY,
      root: ROOT,
      now: NOW,
    });
    expect(report.kind).toBe(VERIFY_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.errors).toEqual([]);
    expect(report.checks).toEqual({
      inventory: true,
      expiryAlerts: true,
      workflow: true,
      notInDeploy: true,
      ciCredentials: true,
      stagingFixture: true,
      documentation: true,
      traceability: true,
      pipeline: true,
    });
  });

  it('fails verify when the workflow gate is missing', () => {
    const report = verifySecretRotationAudit({
      inventory: INVENTORY,
      root: ROOT,
      now: NOW,
      overrides: {
        '.github/workflows/secret-rotation-audit.yml':
          'name: x\non: workflow_dispatch\njobs:\n  other:\n    runs-on: ubuntu-latest\n    steps: []\n',
      },
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.checks.workflow).toBe(false);
  });

  it('marks the pipeline entry as existing and keeps the block aligned', () => {
    const pipeline = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
      'utf8'
    );
    const line = pipeline
      .split(/\r?\n/)
      .find((entry) => entry.includes(PIPELINE_MARK));
    expect(line).toBeTruthy();
    expect(line.length).toBe(100);
  });
});

describe('CLI', () => {
  it('verify writes a PASS report and exits 0', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'verify.json');
    const result = spawnSync(
      process.execPath,
      [
        CLI,
        'verify',
        '--inventory',
        INVENTORY_PATH,
        '--now',
        NOW.toISOString(),
        '--out',
        out,
      ],
      { cwd: ROOT, encoding: 'utf8' }
    );
    expect(result.status).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('PASS');
  });

  it('audit passes on the sample staging fixture and writes the report', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'audit.json');
    const result = spawnSync(
      process.execPath,
      [
        CLI,
        'audit',
        '--input',
        FIXTURE_PATH,
        '--inventory',
        INVENTORY_PATH,
        '--now',
        NOW.toISOString(),
        '--out',
        out,
      ],
      { cwd: ROOT, encoding: 'utf8' }
    );
    expect(result.status).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('PASS');
    expect(report.forceNewDeployment).toBe(false);
  });

  it('audit fails with exit 1 and forceNewDeployment true for stale staging tasks', () => {
    const dir = tmpDir();
    const inputPath = path.join(dir, 'stale-input.json');
    const out = path.join(dir, 'audit.json');
    const input = clone(FIXTURE);
    input.tasks[0].startedAt = '2026-12-09T00:00:00Z';
    fs.writeFileSync(inputPath, JSON.stringify(input));
    const result = spawnSync(
      process.execPath,
      [
        CLI,
        'audit',
        '--input',
        inputPath,
        '--inventory',
        INVENTORY_PATH,
        '--now',
        NOW.toISOString(),
        '--out',
        out,
      ],
      { cwd: ROOT, encoding: 'utf8' }
    );
    expect(result.status).toBe(1);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('FAIL');
    expect(report.forceNewDeployment).toBe(true);
  });

  it('audit accepts --approve-force-production for production', () => {
    const dir = tmpDir();
    const inputPath = path.join(dir, 'prod-input.json');
    const out = path.join(dir, 'audit.json');
    const input = clone(FIXTURE);
    input.environment = 'production';
    input.tasks[0].startedAt = '2026-12-04T00:00:00Z';
    fs.writeFileSync(inputPath, JSON.stringify(input));
    const result = spawnSync(
      process.execPath,
      [
        CLI,
        'audit',
        '--input',
        inputPath,
        '--inventory',
        INVENTORY_PATH,
        '--environment',
        'production',
        '--approve-force-production',
        '--now',
        NOW.toISOString(),
        '--out',
        out,
      ],
      { cwd: ROOT, encoding: 'utf8' }
    );
    expect(result.status).toBe(1);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.forceNewDeployment).toBe(true);
    expect(report.requiresApproval).toBe(false);
  });

  it('audit exits 2 without --input', () => {
    const result = spawnSync(process.execPath, [CLI, 'audit'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    expect(result.status).toBe(2);
  });
});
