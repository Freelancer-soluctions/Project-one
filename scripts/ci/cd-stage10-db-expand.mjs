#!/usr/bin/env node

// ============================================================================
// cd-stage10-db-expand.mjs — Wrapper de migracion EXPAND en produccion
// (change `cd-stage10-db-expand`).
// ============================================================================
// Reutiliza `analyzeMigrations` de `scripts/ci/migration-expand-guard.mjs`
// (Stage 6; no se duplica la politica expand-only).
//
// Reglas:
//   1. Solo migraciones aditivas (ADD COLUMN, CREATE TABLE/INDEX, ADD
//      CONSTRAINT nullable). DROP/RENAME/TRUNCATE/CONTRACT → FAIL (fail-closed).
//   2. Orden: corre despues de IaC apply y antes del deploy de app (canary).
//      El workflow lo garantiza con `needs`; el script valida el estado de IaC
//      (`--iac-status` / STAGE10_IAC_STATUS: PASS | N/A).
//   3. Sin migraciones pendientes/archivos → N/A (exit 0).
//   4. Sin `DATABASE_URL` (o `--dry-run`) no se aplica: `--dry-run` → PASS;
//      sin `DATABASE_URL` → N/A con warning (no bloquea; documentado).
//   5. Si la aplicacion (`prisma migrate deploy`) falla → FAIL (fail-closed).
//   6. CONTRACT (DROP/RENAME) no corre en este release (diferido a
//      cd-stage10-contract-migrations).
//
// Uso:
//   node scripts/ci/cd-stage10-db-expand.mjs \
//     [--migrations apps/server/prisma/migrations] \
//     [--files a.sql,b.sql] [--iac-status PASS|N/A] \
//     [--dry-run] [--now <iso>] [--out stage10-reports/db-expand.json]
// Exit 0 PASS / N/A, 1 FAIL (incl. errores de uso, fail-closed).
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { analyzeMigrations } from './migration-expand-guard.mjs';

export const REPORT_KIND = 'cd-stage10-db-expand';
export const DEFAULT_MIGRATIONS_DIR = 'apps/server/prisma/migrations';
export const DEFAULT_PRISMA_CWD = 'apps/server';
export const APPLY_COMMAND = 'npx --no-install prisma migrate deploy';
export const IAC_STATUSES = ['PASS', 'N/A'];
const NO_PENDING_RE = /no pending migrations/i;

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Devuelve los `migration.sql` de un directorio (recursivo) o de un archivo,
 * ordenados de forma estable.
 */
export function findMigrationFiles(target) {
  const resolved = path.resolve(target);
  if (!fs.existsSync(resolved)) return [];
  const stat = fs.statSync(resolved);
  if (stat.isFile()) return [resolved];
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name === 'migration.sql')
        files.push(full);
    }
  };
  walk(resolved);
  return files.sort();
}

export function readMigrationFiles(filePaths = []) {
  const files = [];
  const errors = [];
  for (const filePath of Array.isArray(filePaths) ? filePaths : []) {
    try {
      files.push({
        path: filePath,
        sql: fs.readFileSync(path.resolve(filePath), 'utf8'),
      });
    } catch (error) {
      errors.push(
        `no se pudo leer ${filePath}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
  return { files, errors };
}

/**
 * Ejecuta `prisma migrate deploy` en `apps/server`. Nunca lanza.
 */
export function runMigrationApply({
  cwd = DEFAULT_PRISMA_CWD,
  env = process.env,
  exec = null,
} = {}) {
  const command = APPLY_COMMAND;
  const runner =
    exec ??
    ((cmd, args, options) =>
      execFileSync(cmd, args, {
        ...options,
        encoding: 'utf8',
        stdio: 'pipe',
      }));
  try {
    const output = runner(
      'npx',
      ['--no-install', 'prisma', 'migrate', 'deploy'],
      {
        cwd,
        env,
      }
    );
    return {
      ok: true,
      command,
      output: typeof output === 'string' ? output.trim() : String(output ?? ''),
      error: null,
    };
  } catch (error) {
    const stderr =
      error && typeof error.stderr === 'string' ? error.stderr.trim() : '';
    const stdout =
      error && typeof error.stdout === 'string' ? error.stdout.trim() : '';
    const message =
      stderr ||
      stdout ||
      (error instanceof Error ? error.message : String(error));
    return { ok: false, command, output: stdout, error: message };
  }
}

/**
 * Evalua el gate de migracion EXPAND de produccion.
 */
export function evaluateGate({
  files = [],
  iacStatus = 'PASS',
  dryRun = false,
  databaseUrl = '',
  prismaCwd = DEFAULT_PRISMA_CWD,
  applyRunner = null,
  inputErrors = [],
  now = new Date(),
} = {}) {
  const date = now instanceof Date ? now : new Date(now);
  const generatedAt = Number.isNaN(date.getTime())
    ? new Date().toISOString()
    : date.toISOString();
  const errors = [...inputErrors];
  const warnings = [];
  const normalizedIac = normalizeText(iacStatus).toUpperCase() || 'PASS';
  if (!IAC_STATUSES.includes(normalizedIac)) {
    errors.push(
      `orden violado: IaC apply no aplicado/valido (iac-status "${normalizedIac}"; se espera PASS | N/A, fail-closed)`
    );
  }
  const base = {
    version: 1,
    kind: REPORT_KIND,
    generatedAt,
    ordering: {
      after: 'cd-stage10-iac-apply',
      before: 'cd-stage10-canary-strategy',
      iacStatus: normalizedIac,
      ok: IAC_STATUSES.includes(normalizedIac),
    },
    migrations: {
      count: 0,
      files: [],
      violations: [],
      waived: [],
    },
    apply: {
      status: 'skipped',
      command: APPLY_COMMAND,
      output: '',
      error: null,
    },
    warnings,
    errors,
  };
  if (errors.length > 0) {
    return { ...base, verdict: 'FAIL', status: 'FAIL' };
  }
  if (!Array.isArray(files) || files.length === 0) {
    return {
      ...base,
      verdict: 'N/A',
      status: 'N/A',
      warnings: [
        'sin migraciones pendientes/archivos SQL: EXPAND N/A (exit 0)',
        ...warnings,
      ],
      apply: { ...base.apply, status: 'skipped', reason: 'no migrations' },
    };
  }
  const analysis = analyzeMigrations({ files });
  const migrationInfo = {
    count: files.length,
    files: files.map((file) => file.path),
    violations: analysis.violations,
    waived: analysis.waived,
  };
  if (analysis.violations.length > 0) {
    errors.push(
      'migracion destructiva/CONTRACT rechazada en EXPAND (solo aditiva; DROP/RENAME/TRUNCATE diferidos a cd-stage10-contract-migrations, fail-closed)'
    );
    for (const violation of analysis.violations) {
      errors.push(
        `${violation.file}:${violation.line} [${violation.kind}] ${violation.target} — ${violation.snippet}`
      );
    }
    return {
      ...base,
      migrations: migrationInfo,
      verdict: 'FAIL',
      status: 'FAIL',
      apply: { ...base.apply, status: 'skipped', reason: 'expand-only failed' },
    };
  }
  if (dryRun) {
    return {
      ...base,
      migrations: migrationInfo,
      verdict: 'PASS',
      status: 'PASS',
      apply: { ...base.apply, status: 'dry-run' },
    };
  }
  if (!normalizeText(databaseUrl)) {
    warnings.push(
      'sin DATABASE_URL de produccion: migracion no aplicada, se registra N/A (no bloquea)'
    );
    return {
      ...base,
      migrations: migrationInfo,
      verdict: 'N/A',
      status: 'N/A',
      apply: { ...base.apply, status: 'skipped', reason: 'no database url' },
    };
  }
  const result =
    typeof applyRunner === 'function'
      ? applyRunner({
          command: APPLY_COMMAND,
          cwd: prismaCwd,
          databaseUrl,
        })
      : runMigrationApply({
          cwd: prismaCwd,
          env: { ...process.env, DATABASE_URL: databaseUrl },
        });
  if (!result || result.ok !== true) {
    const reason = result?.error || 'fallo desconocido';
    errors.push(
      `aplicacion de migracion EXPAND fallo (fail-closed): ${reason}`
    );
    return {
      ...base,
      migrations: migrationInfo,
      verdict: 'FAIL',
      status: 'FAIL',
      apply: {
        status: 'failed',
        command: result?.command ?? APPLY_COMMAND,
        output: result?.output ?? '',
        error: reason,
      },
    };
  }
  const output = normalizeText(result.output);
  if (NO_PENDING_RE.test(output)) {
    return {
      ...base,
      migrations: migrationInfo,
      verdict: 'N/A',
      status: 'N/A',
      warnings: ['sin migraciones pendientes en produccion: N/A (exit 0)'],
      apply: {
        status: 'no-pending',
        command: APPLY_COMMAND,
        output,
        error: null,
      },
    };
  }
  return {
    ...base,
    migrations: migrationInfo,
    verdict: 'PASS',
    status: 'PASS',
    apply: {
      status: 'applied',
      command: APPLY_COMMAND,
      output,
      error: null,
    },
  };
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      args[key] = value;
      i += 1;
    } else {
      args[key] = 'true';
    }
  }
  return args;
}

function runCli(argv) {
  const args = parseArgs(argv);
  const outPath = path.resolve(args.out || 'stage10-reports/db-expand.json');
  const inputErrors = [];
  let filePaths = [];
  if (typeof args.files === 'string') {
    filePaths = args.files
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item !== '');
  } else {
    const migrationsDir = args.migrations || DEFAULT_MIGRATIONS_DIR;
    if (!fs.existsSync(path.resolve(migrationsDir))) {
      inputErrors.push(`migrations dir inexistente: ${migrationsDir}`);
    } else {
      filePaths = findMigrationFiles(migrationsDir);
    }
  }
  const { files, errors: readErrors } = readMigrationFiles(filePaths);
  inputErrors.push(...readErrors);
  const databaseUrl = args['database-url'] ?? process.env.DATABASE_URL ?? '';
  const report = evaluateGate({
    files,
    iacStatus: args['iac-status'] ?? process.env.STAGE10_IAC_STATUS ?? 'PASS',
    dryRun: args['dry-run'] === 'true',
    databaseUrl,
    prismaCwd: args['prisma-cwd'] || DEFAULT_PRISMA_CWD,
    inputErrors,
    now: args.now || new Date(),
  });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  for (const warning of report.warnings) {
    console.log(`::warning title=Stage 10 DB EXPAND::${warning}`);
  }
  if (report.verdict === 'FAIL') {
    console.error('❌ Stage 10 DB EXPAND FAIL (fail-closed):');
    for (const error of report.errors) console.error(`   ${error}`);
    console.error(`   report=${outPath}`);
    return 1;
  }
  if (report.verdict === 'N/A') {
    console.log(
      `⏭️  Stage 10 DB EXPAND N/A (sin migraciones pendientes / sin DB) → ${outPath}`
    );
    return 0;
  }
  console.log(
    `✅ Stage 10 DB EXPAND PASS: ${report.migrations.count} migration(s) expand-only, apply=${report.apply.status} → ${outPath}`
  );
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
