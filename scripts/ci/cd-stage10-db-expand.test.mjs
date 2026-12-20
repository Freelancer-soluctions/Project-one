import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_MIGRATIONS_DIR,
  REPORT_KIND,
  evaluateGate,
  findMigrationFiles,
  readMigrationFiles,
  runMigrationApply,
} from './cd-stage10-db-expand.mjs';

const CLI = fileURLToPath(
  new URL('./cd-stage10-db-expand.mjs', import.meta.url)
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

function tempMigrations(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'db-expand-'));
  createdDirs.push(dir);
  for (const [rel, sql] of Object.entries(files)) {
    const target = path.join(dir, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, sql, 'utf8');
  }
  return dir;
}

function file(rel, sql) {
  return { path: rel, sql };
}

function runCli(args, env = {}) {
  try {
    const stdout = execFileSync(process.execPath, [CLI, ...args], {
      cwd: ROOT,
      stdio: 'pipe',
      env: { ...process.env, DATABASE_URL: '', ...env },
    });
    return { code: 0, output: stdout.toString() };
  } catch (error) {
    return {
      code: error.status,
      output: `${error.stdout?.toString() ?? ''}${error.stderr?.toString() ?? ''}`,
    };
  }
}

const ADDITIVE = 'ALTER TABLE "User" ADD COLUMN "nickname" TEXT;';
const DROP = 'ALTER TABLE "User" DROP COLUMN "legacyFlag";';

describe('migraciones expand-only (tasks 1.1, 2.1, D1, D2)', () => {
  it('accepts additive migrations (expand-only -> pass)', () => {
    const report = evaluateGate({
      files: [file('m1/migration.sql', ADDITIVE)],
      dryRun: true,
      now: NOW,
    });
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.migrations.violations).toEqual([]);
    expect(report.apply.status).toBe('dry-run');
  });

  it('reuses migration-expand-guard.mjs for the expand-only policy', () => {
    const source = fs.readFileSync(
      path.join(ROOT, 'scripts/ci/cd-stage10-db-expand.mjs'),
      'utf8'
    );
    expect(source).toContain("from './migration-expand-guard.mjs'");
    expect(source).toContain('analyzeMigrations');
  });

  it('fails closed on DROP/RENAME/TRUNCATE (CONTRACT rejected, drop -> fail)', () => {
    const report = evaluateGate({
      files: [file('m1/migration.sql', DROP)],
      dryRun: true,
      now: NOW,
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.errors.join(' ')).toContain('DROP COLUMN');
    expect(report.errors.join(' ')).toContain('cd-stage10-contract-migrations');
    expect(report.apply.status).toBe('skipped');
  });

  it('rejects a mix of additive and destructive statements', () => {
    const report = evaluateGate({
      files: [
        file('m1/migration.sql', ADDITIVE),
        file('m2/migration.sql', 'DROP TABLE "Legacy";'),
      ],
      dryRun: true,
      now: NOW,
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.migrations.violations[0].kind).toBe('DROP TABLE');
  });

  it('allows dropping an object created in the same migration set', () => {
    const report = evaluateGate({
      files: [
        file(
          'm1/migration.sql',
          'CREATE TABLE "Temp" ("id" SERIAL);\nDROP TABLE "Temp";'
        ),
      ],
      dryRun: true,
      now: NOW,
    });
    expect(report.verdict).toBe('PASS');
    expect(report.migrations.waived).toHaveLength(1);
  });

  it('keeps the current repository migrations expand-only', () => {
    const filePaths = findMigrationFiles(
      path.join(ROOT, DEFAULT_MIGRATIONS_DIR)
    );
    expect(filePaths.length).toBeGreaterThan(0);
    const { files, errors } = readMigrationFiles(filePaths);
    expect(errors).toEqual([]);
    const report = evaluateGate({ files, dryRun: true, now: NOW });
    expect(report.verdict).toBe('PASS');
    expect(report.migrations.count).toBe(filePaths.length);
  });
});

describe('orden y N/A (tasks 1.2, 1.4, D3)', () => {
  it('fails closed when the ordering is violated (IaC not applied)', () => {
    const report = evaluateGate({
      files: [file('m1/migration.sql', ADDITIVE)],
      iacStatus: 'FAIL',
      dryRun: true,
      now: NOW,
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.ordering.ok).toBe(false);
    expect(report.errors.join(' ')).toContain('orden violado');
  });

  it('accepts IaC N/A as valid ordering', () => {
    const report = evaluateGate({
      files: [file('m1/migration.sql', ADDITIVE)],
      iacStatus: 'N/A',
      dryRun: true,
      now: NOW,
    });
    expect(report.verdict).toBe('PASS');
    expect(report.ordering.iacStatus).toBe('N/A');
  });

  it('records N/A exit 0 when there are no pending migrations', () => {
    const report = evaluateGate({ files: [], now: NOW });
    expect(report.verdict).toBe('N/A');
    expect(report.errors).toEqual([]);
    expect(report.warnings.join(' ')).toContain('N/A');
    expect(report.apply.status).toBe('skipped');
  });
});

describe('aplicacion de la migracion (task 1.3, D4)', () => {
  it('fails closed when the apply fails', () => {
    const report = evaluateGate({
      files: [file('m1/migration.sql', ADDITIVE)],
      databaseUrl: 'postgresql://prod',
      now: NOW,
      applyRunner: () => ({ ok: false, error: 'connection refused' }),
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.errors.join(' ')).toContain('connection refused');
    expect(report.apply.status).toBe('failed');
    expect(report.apply.command).toBe('npx --no-install prisma migrate deploy');
  });

  it('records N/A when prisma reports no pending migrations', () => {
    const report = evaluateGate({
      files: [file('m1/migration.sql', ADDITIVE)],
      databaseUrl: 'postgresql://prod',
      now: NOW,
      applyRunner: () => ({
        ok: true,
        command: 'npx --no-install prisma migrate deploy',
        output: 'No pending migrations to apply.',
      }),
    });
    expect(report.verdict).toBe('N/A');
    expect(report.apply.status).toBe('no-pending');
    expect(report.warnings.join(' ')).toContain('sin migraciones pendientes');
  });

  it('applies when DATABASE_URL is present and reports PASS', () => {
    let received = null;
    const report = evaluateGate({
      files: [file('m1/migration.sql', ADDITIVE)],
      databaseUrl: 'postgresql://prod',
      now: NOW,
      applyRunner: (input) => {
        received = input;
        return {
          ok: true,
          command: input.command,
          output: '1 migration applied.',
        };
      },
    });
    expect(report.verdict).toBe('PASS');
    expect(report.apply.status).toBe('applied');
    expect(received.databaseUrl).toBe('postgresql://prod');
    expect(received.cwd).toBe('apps/server');
  });

  it('records N/A with a warning when DATABASE_URL is missing', () => {
    const report = evaluateGate({
      files: [file('m1/migration.sql', ADDITIVE)],
      databaseUrl: '',
      now: NOW,
    });
    expect(report.verdict).toBe('N/A');
    expect(report.apply.status).toBe('skipped');
    expect(report.warnings.join(' ')).toContain('DATABASE_URL');
  });

  it('runMigrationApply returns ok=false instead of throwing', () => {
    const result = runMigrationApply({
      exec: () => {
        throw Object.assign(new Error('boom'), { stderr: 'db down' });
      },
    });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('db down');
  });

  it('fails closed when the migrations directory is missing', () => {
    const dir = tempMigrations({});
    const out = path.join(dir, 'report.json');
    const result = runCli([
      '--migrations',
      path.join(dir, 'does-not-exist'),
      '--out',
      out,
    ]);
    expect(result.code).toBe(1);
  });
});

describe('CLI y wiring en deploy.yml', () => {
  it('CLI exits 0 (N/A) when there are no migration files', () => {
    const dir = tempMigrations({});
    const out = path.join(dir, 'report.json');
    const result = runCli(['--migrations', dir, '--out', out]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('N/A');
  });

  it('CLI dry-run exits 0 for an additive migration', () => {
    const dir = tempMigrations({
      '20260101_add_nickname/migration.sql': ADDITIVE,
    });
    const out = path.join(dir, 'report.json');
    const result = runCli(['--migrations', dir, '--dry-run', '--out', out]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('PASS');
    expect(report.migrations.count).toBe(1);
  });

  it('CLI fails (exit 1) for a destructive migration', () => {
    const dir = tempMigrations({
      '20260101_drop_legacy/migration.sql': DROP,
    });
    const out = path.join(dir, 'report.json');
    const result = runCli(['--migrations', dir, '--dry-run', '--out', out]);
    expect(result.code).toBe(1);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('FAIL');
  });

  it('wires the Stage 10 job in deploy.yml after iac-apply and before canary', () => {
    const job = deploy.jobs['cd-stage10-db-expand'];
    expect(job).toBeTruthy();
    expect(job.needs).toEqual(['cd-stage10-iac-apply']);
    expect(job.if).toBe('success()');
    expect(deploy.jobs['cd-stage10-iac-apply']).toBeTruthy();
    const canaryStrategy = deploy.jobs['cd-stage10-canary-strategy'];
    expect(canaryStrategy.needs).toEqual(['cd-stage10-db-expand']);
    const scriptStep = job.steps.find(
      (step) =>
        typeof step.run === 'string' &&
        step.run.includes('scripts/ci/cd-stage10-db-expand.mjs')
    );
    expect(scriptStep).toBeTruthy();
    expect(scriptStep.run).toContain('apps/server/prisma/migrations');
    const upload = job.steps.find((step) =>
      String(step.uses ?? '').startsWith('actions/upload-artifact@')
    );
    expect(upload?.with?.name).toBe(
      'evidence-stage10-db-expand-${{ github.run_id }}'
    );
  });
});
