import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { analyzeMigrations } from './migration-expand-guard.mjs';

const SCRIPT = fileURLToPath(
  new URL('./migration-expand-guard.mjs', import.meta.url)
);
const CI_WORKFLOW = fileURLToPath(
  new URL('../../.github/workflows/ci.yml', import.meta.url)
);

function analyze(sql) {
  return analyzeMigrations({ files: [{ path: 'migration.sql', sql }] });
}

function violationsOf(sql) {
  return analyze(sql).violations.map((entry) => entry.kind);
}

describe('analyzeMigrations — expand-only', () => {
  it('accepts additive migrations', () => {
    const result = analyze(`
      CREATE TABLE "ProductTag" ("id" SERIAL PRIMARY KEY, "name" TEXT NOT NULL);
      CREATE INDEX "ProductTag_name_idx" ON "ProductTag"("name");
      ALTER TABLE "Product" ADD COLUMN "sku" TEXT;
      ALTER TABLE "Product" ADD CONSTRAINT "Product_sku_key" UNIQUE ("sku");
    `);

    expect(result.violations).toEqual([]);
  });

  it('rejects DROP TABLE of an object that predates the PR', () => {
    expect(violationsOf('DROP TABLE "LegacyOrder";')).toEqual(['DROP TABLE']);
  });

  it('rejects DROP COLUMN', () => {
    expect(
      violationsOf('ALTER TABLE "User" DROP COLUMN "legacyFlag";')
    ).toEqual(['DROP COLUMN']);
  });

  it('rejects DROP INDEX', () => {
    expect(violationsOf('DROP INDEX "User_email_idx";')).toEqual([
      'DROP INDEX',
    ]);
  });

  it('rejects DROP CONSTRAINT', () => {
    expect(
      violationsOf('ALTER TABLE "User" DROP CONSTRAINT "User_email_key";')
    ).toEqual(['DROP CONSTRAINT']);
  });

  it('rejects TRUNCATE', () => {
    expect(violationsOf('TRUNCATE TABLE "AuditLog";')).toEqual(['TRUNCATE']);
  });

  it('rejects column and table renames', () => {
    expect(
      violationsOf('ALTER TABLE "User" RENAME COLUMN "mail" TO "email";')
    ).toEqual(['RENAME COLUMN']);
    expect(violationsOf('ALTER TABLE "User" RENAME TO "Account";')).toEqual([
      'RENAME',
    ]);
  });

  it('allows dropping a table created in the same PR', () => {
    const result = analyze(`
      CREATE TABLE "TempMigrationTable" ("id" SERIAL PRIMARY KEY);
      DROP TABLE "TempMigrationTable";
    `);

    expect(result.violations).toEqual([]);
    expect(result.waived).toHaveLength(1);
  });

  it('allows dropping a column added in the same PR', () => {
    const result = analyze(`
      ALTER TABLE "Product" ADD COLUMN "temp_code" TEXT;
      ALTER TABLE "Product" DROP COLUMN "temp_code";
    `);

    expect(result.violations).toEqual([]);
  });

  it('allows dropping an index created in the same PR', () => {
    const result = analyze(`
      CREATE INDEX "Product_temp_idx" ON "Product"("sku");
      DROP INDEX "Product_temp_idx";
    `);

    expect(result.violations).toEqual([]);
  });

  it('allows dropping a constraint added in the same PR', () => {
    const result = analyze(`
      ALTER TABLE "Product" ADD CONSTRAINT "Product_temp_key" UNIQUE ("sku");
      ALTER TABLE "Product" DROP CONSTRAINT "Product_temp_key";
    `);

    expect(result.violations).toEqual([]);
  });

  it('does not treat objects created in another PR as expand-safe', () => {
    const result = analyze(`
      CREATE TABLE "NewThing" ("id" SERIAL PRIMARY KEY);
      DROP TABLE "OldThing";
    `);

    expect(result.violations.map((entry) => entry.target)).toEqual([
      '"OldThing"',
    ]);
  });

  it('ignores destructive statements inside SQL comments', () => {
    const sql = `
      -- DROP TABLE "User"; (rollback manual, no se ejecuta)
      /* TRUNCATE "AuditLog"; */
      ALTER TABLE "User" ADD COLUMN "nickname" TEXT;
    `;

    expect(analyze(sql).violations).toEqual([]);
  });

  it('reports file and line for each violation', () => {
    const result = analyzeMigrations({
      files: [
        {
          path: 'apps/server/prisma/migrations/x/migration.sql',
          sql: 'CREATE TABLE "A" ("id" SERIAL);\nALTER TABLE "Existing" DROP COLUMN "b";\n',
        },
      ],
    });

    expect(result.violations[0]).toMatchObject({
      kind: 'DROP COLUMN',
      line: 2,
      target: '"Existing"."b"',
    });
  });
});

describe('migration-expand-guard (CLI)', () => {
  const writeSql = (sql) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'expand-guard-'));
    const file = path.join(dir, 'migration.sql');
    writeFileSync(file, sql, 'utf8');
    return file;
  };

  it('exits 0 for an additive migration', () => {
    const stdout = execFileSync(
      process.execPath,
      [SCRIPT, '--files', writeSql('ALTER TABLE "User" ADD COLUMN "x" TEXT;')],
      { stdio: 'pipe', encoding: 'utf8' }
    );

    expect(stdout).toContain('Expand-only guard OK');
  });

  it('exits 1 for a destructive migration', () => {
    let status = 0;
    let stderr = '';
    try {
      execFileSync(
        process.execPath,
        [SCRIPT, '--files', writeSql('ALTER TABLE "User" DROP COLUMN "x";')],
        { stdio: 'pipe', encoding: 'utf8' }
      );
    } catch (error) {
      status = error.status;
      stderr = error.stderr ?? '';
    }

    expect(status).toBe(1);
    expect(stderr).toContain('DROP COLUMN');
    expect(stderr).toContain('expand-approved');
  });

  it('exits 0 with --allow-destructive but reports the waiver', () => {
    const stdout = execFileSync(
      process.execPath,
      [
        SCRIPT,
        '--files',
        writeSql('ALTER TABLE "User" DROP COLUMN "x";'),
        '--allow-destructive',
      ],
      { stdio: 'pipe', encoding: 'utf8' }
    );

    expect(stdout).toContain('expand-approved');
  });

  it('exits 0 when the PR has no SQL migrations', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'expand-guard-empty-'));
    const stdout = execFileSync(process.execPath, [SCRIPT, '--files', dir], {
      stdio: 'pipe',
      encoding: 'utf8',
    });

    expect(stdout).toContain('no toca migraciones');
  });
});

describe('ci.yml wiring (expand-only guard)', () => {
  const workflow = readFileSync(CI_WORKFLOW, 'utf8');

  it('runs the guard in the db-contract job', () => {
    expect(workflow).toContain('scripts/ci/migration-expand-guard.mjs');
    expect(workflow).toContain('Guard expand-only migrations');
    expect(workflow).toContain(
      'contains(github.event.pull_request.labels.*.name, '
    );
  });
});
