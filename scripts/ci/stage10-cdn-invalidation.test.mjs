import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_MONTHLY_LIMIT,
  REPORT_KIND,
  buildInvalidationArgs,
  classifyPaths,
  evaluateGate,
  evaluateQuota,
  isVersionedPath,
  monthKey,
  runCloudFrontInvalidation,
} from './stage10-cdn-invalidation.mjs';

const CLI = fileURLToPath(
  new URL('./stage10-cdn-invalidation.mjs', import.meta.url)
);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const deploy = parse(
  fs.readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8')
);
const NOW = new Date('2026-12-19T12:00:00Z');

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdn-invalidation-'));
  createdDirs.push(dir);
  return dir;
}

function runCli(args, env = {}) {
  try {
    const stdout = execFileSync(process.execPath, [CLI, ...args], {
      cwd: ROOT,
      stdio: 'pipe',
      env: {
        ...process.env,
        STAGE10_CLOUDFRONT_DISTRIBUTION_ID: '',
        ...env,
      },
    });
    return { code: 0, output: stdout.toString() };
  } catch (error) {
    return {
      code: error.status,
      output: `${error.stdout?.toString() ?? ''}${error.stderr?.toString() ?? ''}`,
    };
  }
}

describe('paths no versionados (task 1.2, D1, D3)', () => {
  it('detects hashed asset names as versioned', () => {
    expect(isVersionedPath('/assets/index-3f2a1b9c.js')).toBe(true);
    expect(isVersionedPath('/main.a1b2c3d4.css')).toBe(true);
    expect(isVersionedPath('/assets/app.abcdef123456.chunk.js')).toBe(true);
    expect(isVersionedPath('/static/js/main.deadbeef.js')).toBe(true);
  });

  it('treats non-hashed paths and wildcards as non-versioned', () => {
    expect(isVersionedPath('/')).toBe(false);
    expect(isVersionedPath('/index.html')).toBe(false);
    expect(isVersionedPath('/*')).toBe(false);
    expect(isVersionedPath('/api/health')).toBe(false);
  });

  it('separates non-versioned paths and skips hashed assets', () => {
    const result = classifyPaths([
      '/',
      '/index.html',
      '/assets/index-3f2a1b9c.js',
      '/*',
      '/index.html',
      '/main.a1b2c3d4.css',
    ]);
    expect(result.errors).toEqual([]);
    expect(result.invalidate).toEqual(['/', '/index.html', '/*']);
    expect(result.skipped).toEqual([
      { path: '/assets/index-3f2a1b9c.js', reason: 'versioned-hash' },
      { path: '/main.a1b2c3d4.css', reason: 'versioned-hash' },
    ]);
  });

  it('rejects invalid paths without a leading slash', () => {
    const result = classifyPaths(['index.html']);
    expect(result.invalidate).toEqual([]);
    expect(result.errors.join(' ')).toContain('path invalido');
  });
});

describe('cuota 1.000 paths/mes account-wide (task 1.3, D4)', () => {
  it('counts paths under the monthly limit', () => {
    const result = evaluateQuota({
      ledger: { month: '2026-12', count: 10 },
      month: '2026-12',
      additional: 3,
      monthlyLimit: DEFAULT_MONTHLY_LIMIT,
    });
    expect(result.status).toBe('OK');
    expect(result.used).toBe(10);
    expect(result.total).toBe(13);
    expect(result.remaining).toBe(987);
    expect(result.warnings).toEqual([]);
  });

  it('emits a warning when the quota is exceeded', () => {
    const result = evaluateQuota({
      ledger: { month: '2026-12', count: 999 },
      month: '2026-12',
      additional: 2,
      monthlyLimit: 1000,
    });
    expect(result.status).toBe('EXCEEDED');
    expect(result.total).toBe(1001);
    expect(result.remaining).toBe(0);
    expect(result.warnings.join(' ')).toContain('cuota CDN excedida');
  });

  it('resets the counter when the month changes', () => {
    const result = evaluateQuota({
      ledger: { month: '2026-11', count: 999 },
      month: '2026-12',
      additional: 1,
      monthlyLimit: 1000,
    });
    expect(result.used).toBe(0);
    expect(result.total).toBe(1);
    expect(result.status).toBe('OK');
  });

  it('counts a wildcard as one path', () => {
    const classified = classifyPaths(['/*']);
    expect(classified.invalidate).toEqual(['/*']);
    const quota = evaluateQuota({
      ledger: null,
      month: '2026-12',
      additional: classified.invalidate.length,
      monthlyLimit: 1000,
    });
    expect(quota.total).toBe(1);
  });

  it('fails closed on an invalid monthly limit', () => {
    const result = evaluateQuota({
      month: '2026-12',
      additional: 1,
      monthlyLimit: 0,
    });
    expect(result.status).toBe('INVALID');
    expect(result.errors.join(' ')).toContain('monthly-limit invalido');
  });
});

describe('invalidacion CloudFront (task 1.2)', () => {
  it('builds the aws cloudfront create-invalidation command', () => {
    const args = buildInvalidationArgs({
      distributionId: 'E123',
      paths: ['/index.html', '/*'],
    });
    expect(args).toEqual([
      'cloudfront',
      'create-invalidation',
      '--distribution-id',
      'E123',
      '--paths',
      '/index.html',
      '/*',
    ]);
  });

  it('smoke: invalidating a non-versioned path succeeds', () => {
    const report = evaluateGate({
      distributionId: 'E123',
      paths: ['/index.html'],
      rolloutWeight: 100,
      now: NOW,
      invalidator: ({ args, command }) => ({
        ok: true,
        command,
        args,
        output: '{"Invalidation":{"Id":"I123"}}',
      }),
    });
    expect(report.verdict).toBe('PASS');
    expect(report.paths.invalidate).toEqual(['/index.html']);
    expect(report.invalidation.status).toBe('applied');
    expect(report.invalidation.command).toContain('create-invalidation');
    expect(report.advisory).toBe(false);
  });

  it('returns an advisory failure when the invalidation call fails', () => {
    const report = evaluateGate({
      distributionId: 'E123',
      paths: ['/index.html'],
      now: NOW,
      invalidator: () => ({ ok: false, error: 'AccessDenied' }),
    });
    expect(report.verdict).toBe('ADVISORY');
    expect(report.advisory).toBe(true);
    expect(report.errors).toEqual([]);
    expect(report.warnings.join(' ')).toContain('AccessDenied');
    expect(report.ledgerNext).toBeNull();
  });

  it('runCloudFrontInvalidation returns ok=false instead of throwing', () => {
    const result = runCloudFrontInvalidation({
      distributionId: 'E123',
      paths: ['/index.html'],
      exec: () => {
        throw new Error('aws not found');
      },
    });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('aws not found');
  });
});

describe('precondiciones y N/A (tasks 1.1, 1.4, D2, D5)', () => {
  it('records N/A exit 0 when CloudFront is not configured', () => {
    const report = evaluateGate({
      distributionId: '',
      paths: ['/index.html'],
      now: NOW,
    });
    expect(report.verdict).toBe('N/A');
    expect(report.advisory).toBe(true);
    expect(report.cloudfront.configured).toBe(false);
    expect(report.invalidation.status).toBe('skipped');
    expect(report.errors).toEqual([]);
    expect(report.warnings.join(' ')).toContain('N/A');
  });

  it('fails when the invalidation runs before the rollout reaches 100%', () => {
    const report = evaluateGate({
      distributionId: 'E123',
      paths: ['/index.html'],
      rolloutWeight: 50,
      now: NOW,
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.errors.join(' ')).toContain('100%');
  });

  it('fails closed on an invalid rollout weight', () => {
    const report = evaluateGate({
      distributionId: 'E123',
      paths: ['/index.html'],
      rolloutWeight: 'abc',
      now: NOW,
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.errors.join(' ')).toContain('rollout-weight invalido');
  });

  it('does not invalidate hashed assets (skipped)', () => {
    const report = evaluateGate({
      distributionId: 'E123',
      paths: ['/assets/index-3f2a1b9c.js'],
      now: NOW,
      dryRun: true,
    });
    expect(report.verdict).toBe('PASS');
    expect(report.paths.invalidate).toEqual([]);
    expect(report.paths.skipped).toHaveLength(1);
    expect(report.invalidation.status).toBe('skipped');
  });
});

describe('gate, cuota y CLI', () => {
  it('dry-run reports the command without updating the ledger', () => {
    const report = evaluateGate({
      distributionId: 'E123',
      paths: ['/index.html', '/', '/assets/app-1234abcd.js'],
      now: NOW,
      dryRun: true,
    });
    expect(report.verdict).toBe('PASS');
    expect(report.invalidation.status).toBe('dry-run');
    expect(report.ledgerNext).toBeNull();
    expect(report.quota.additional).toBe(2);
  });

  it('updates the monthly ledger after a successful invalidation', () => {
    const report = evaluateGate({
      distributionId: 'E123',
      paths: ['/', '/index.html'],
      quotaLedger: { month: '2026-12', count: 5 },
      now: NOW,
      invalidator: () => ({ ok: true, command: [], output: '' }),
    });
    expect(report.quota.used).toBe(5);
    expect(report.quota.total).toBe(7);
    expect(report.ledgerNext).toMatchObject({ month: '2026-12', count: 7 });
  });

  it('emits a warning (not a failure) when the quota is exceeded', () => {
    const report = evaluateGate({
      distributionId: 'E123',
      paths: ['/', '/index.html'],
      quotaLedger: { month: '2026-12', count: 999 },
      now: NOW,
      dryRun: true,
    });
    expect(report.verdict).toBe('PASS');
    expect(report.quota.status).toBe('EXCEEDED');
    expect(report.warnings.join(' ')).toContain('cuota CDN excedida');
  });

  it('CLI returns N/A (exit 0) when no distribution id is set', () => {
    const dir = tempDir();
    const out = path.join(dir, 'report.json');
    const result = runCli(['--out', out]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('N/A');
  });

  it('CLI dry-run PASS exits 0 and writes the report', () => {
    const dir = tempDir();
    const out = path.join(dir, 'report.json');
    const result = runCli([
      '--distribution-id',
      'E123',
      '--paths',
      '/index.html,/*,/assets/app-1234abcd.js',
      '--dry-run',
      '--out',
      out,
    ]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('PASS');
    expect(report.paths.invalidate).toEqual(['/index.html', '/*']);
    expect(report.paths.skipped).toHaveLength(1);
    expect(report.invalidation.status).toBe('dry-run');
  });

  it('CLI fails (exit 1) when the rollout weight is below 100', () => {
    const dir = tempDir();
    const out = path.join(dir, 'report.json');
    const result = runCli([
      '--distribution-id',
      'E123',
      '--paths',
      '/index.html',
      '--rollout-weight',
      '50',
      '--out',
      out,
    ]);
    expect(result.code).toBe(1);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('FAIL');
  });

  it('CLI reads distribution id and weight from environment', () => {
    const dir = tempDir();
    const out = path.join(dir, 'report.json');
    const result = runCli(
      ['--paths', '/index.html', '--dry-run', '--out', out],
      {
        STAGE10_CLOUDFRONT_DISTRIBUTION_ID: 'E999',
        STAGE10_ROLLOUT_WEIGHT: '100',
      }
    );
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.cloudfront.distributionId).toBe('E999');
  });

  it('wires the Stage 10 job in deploy.yml with needs and if: success()', () => {
    const job = deploy.jobs['cd-stage10-cdn-invalidation'];
    expect(job).toBeTruthy();
    expect(job.needs).toEqual(['cd-stage10-canary-analysis-rollback']);
    expect(job.if).toBe('success()');
    const scriptStep = job.steps.find(
      (step) =>
        typeof step.run === 'string' &&
        step.run.includes('scripts/ci/stage10-cdn-invalidation.mjs')
    );
    expect(scriptStep).toBeTruthy();
    expect(scriptStep.run).toContain('deploy/cdn/invalidation-paths.txt');
    const upload = job.steps.find((step) =>
      String(step.uses ?? '').startsWith('actions/upload-artifact@')
    );
    expect(upload?.with?.name).toBe(
      'evidence-stage10-cdn-invalidation-${{ github.run_id }}'
    );
  });

  it('monthKey formats UTC year-month', () => {
    expect(monthKey(NOW)).toBe('2026-12');
  });
});
