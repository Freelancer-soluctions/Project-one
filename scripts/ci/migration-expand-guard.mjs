#!/usr/bin/env node

// ============================================================================
// migration-expand-guard.mjs — guard de migraciones expand-only
// (change `cd-stage6-db-migrations-staging`)
// ============================================================================
// En el deploy de staging el orden es:
//
//   register-task-definition (imagen nueva, sin tráfico)
//     → migrate (one-off task, `prisma migrate deploy`)
//     → update-service (el código nuevo pasa a servir)
//
// Durante la ventana entre `migrate` y `update-service` convive el CÓDIGO
// VIEJO con el ESQUEMA NUEVO. Por eso toda migración del PR debe ser
// *expand-only* (estrictamente aditiva): DROP/RENAME/TRUNCATE rompen el código
// anterior aunque el nuevo funcione.
//
// Este script corre en el job `db-contract` (PR) y falla si un fichero
// `migration.sql` tocado por el PR contiene una operación destructiva. La
// excepción es un objeto CREADO en el mismo PR (crear y borrar en el mismo
// deploy es expand-safe, porque el código viejo nunca vio ese objeto).
//
// Override: label `expand-approved` aplicada por un mantenedor (rol triage o
// write). El autor del PR no puede auto-aprobarse. Ver
// `docs/ci-cd/stage-6-db-migrations.md` §5.
//
// Uso:
//   node scripts/ci/migration-expand-guard.mjs --base origin/main \
//     [--root apps/server/prisma/migrations] [--allow-destructive]
//   node scripts/ci/migration-expand-guard.mjs --files a.sql,b.sql
//
// Exit: 0 sin violaciones (o waiver explícito), 1 violaciones o error de git.
// ============================================================================

import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT_ROOT = 'apps/server/prisma/migrations';

const IDENT = String.raw`(?:"[^"]+"|[\w$]+)`;
const QUALIFIED = `${IDENT}(?:\\.${IDENT})?`;

function normalizeName(raw) {
  if (!raw) return null;
  return raw.replace(/"/g, '').split('.').pop().toLowerCase();
}

/** Sustituye comentarios por espacios conservando offsets y saltos de línea. */
function stripComments(sql) {
  return sql
    .replace(/--[^\n]*/g, (match) => ' '.repeat(match.length))
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '));
}

function lineAt(sql, index) {
  let line = 1;
  for (let i = 0; i < index && i < sql.length; i += 1) {
    if (sql[i] === '\n') line += 1;
  }
  return line;
}

function snippetAt(sql, index) {
  const end = sql.indexOf('\n', index);
  return sql.slice(index, end === -1 ? sql.length : end).trim();
}

/**
 * Analiza migraciones y devuelve las operaciones destructivas que NO están
 * justificadas por un objeto creado en el mismo PR.
 *
 * @param {{ files: { path: string, sql: string }[] }} input
 * @returns {{
 *   violations: { file: string, kind: string, target: string, line: number, snippet: string }[],
 *   created: string[],
 *   waived: { file: string, kind: string, target: string, reason: string }[]
 * }}
 */
export function analyzeMigrations({ files }) {
  const createdTables = new Set();
  const createdIndexes = new Set();
  const createdConstraints = new Set();
  const createdColumns = new Set();
  const created = [];

  const add = (set, name, label) => {
    if (!name) return;
    set.add(name);
    created.push(`${label}:${name}`);
  };

  const texts = files.map((file) => {
    const sql = stripComments(file.sql);

    for (const match of sql.matchAll(
      new RegExp(
        String.raw`\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(${QUALIFIED})`,
        'gi'
      )
    )) {
      add(createdTables, normalizeName(match[1]), 'table');
    }
    for (const match of sql.matchAll(
      new RegExp(
        String.raw`\bCREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(${QUALIFIED})`,
        'gi'
      )
    )) {
      add(createdIndexes, normalizeName(match[1]), 'index');
    }
    for (const match of sql.matchAll(
      new RegExp(String.raw`\bADD\s+CONSTRAINT\s+(${IDENT})`, 'gi')
    )) {
      add(createdConstraints, normalizeName(match[1]), 'constraint');
    }
    for (const match of sql.matchAll(
      new RegExp(
        String.raw`\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(${QUALIFIED})\s+ADD\s+(?!CONSTRAINT\b)(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(${IDENT})`,
        'gi'
      )
    )) {
      const table = normalizeName(match[1]);
      add(createdColumns, `${table}.${normalizeName(match[2])}`, 'column');
    }

    return { ...file, sql };
  });

  const violations = [];
  const waived = [];

  const check = (file, sql, index, kind, name, target, allowed) => {
    const entry = {
      file: file.path,
      kind,
      target,
      line: lineAt(sql, index),
      snippet: snippetAt(sql, index),
    };
    if (allowed) {
      waived.push({
        ...entry,
        reason: name ? `"${name}" se creó en este mismo PR` : 'objeto del PR',
      });
      return;
    }
    violations.push(entry);
  };

  for (const file of texts) {
    const sql = file.sql;

    for (const match of sql.matchAll(
      new RegExp(
        String.raw`\bDROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(${QUALIFIED})`,
        'gi'
      )
    )) {
      const name = normalizeName(match[1]);
      check(
        file,
        sql,
        match.index,
        'DROP TABLE',
        name,
        match[1],
        createdTables.has(name)
      );
    }

    for (const match of sql.matchAll(
      new RegExp(
        String.raw`\bDROP\s+INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+EXISTS\s+)?(${QUALIFIED})`,
        'gi'
      )
    )) {
      const name = normalizeName(match[1]);
      check(
        file,
        sql,
        match.index,
        'DROP INDEX',
        name,
        match[1],
        createdIndexes.has(name)
      );
    }

    for (const match of sql.matchAll(
      new RegExp(
        String.raw`\bDROP\s+CONSTRAINT\s+(?:IF\s+EXISTS\s+)?(${IDENT})`,
        'gi'
      )
    )) {
      const name = normalizeName(match[1]);
      check(
        file,
        sql,
        match.index,
        'DROP CONSTRAINT',
        name,
        match[1],
        createdConstraints.has(name)
      );
    }

    for (const match of sql.matchAll(
      new RegExp(
        String.raw`\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(${QUALIFIED})\s+DROP\s+(?!CONSTRAINT\b)(?:COLUMN\s+)?(?:IF\s+EXISTS\s+)?(${IDENT})`,
        'gi'
      )
    )) {
      const table = normalizeName(match[1]);
      const column = normalizeName(match[2]);
      check(
        file,
        sql,
        match.index,
        'DROP COLUMN',
        `${table}.${column}`,
        `${match[1]}.${match[2]}`,
        createdTables.has(table) || createdColumns.has(`${table}.${column}`)
      );
    }

    // `RENAME COLUMN x TO y` (o la forma corta `RENAME x TO y`). La forma
    // `RENAME TO t2` (tabla) se analiza aparte para no duplicar el match.
    for (const match of sql.matchAll(
      new RegExp(
        String.raw`\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(${QUALIFIED})\s+RENAME\s+(?:COLUMN\s+)?(?!TO\b)(${IDENT})\s+TO\s+`,
        'gi'
      )
    )) {
      const table = normalizeName(match[1]);
      const column = normalizeName(match[2]);
      check(
        file,
        sql,
        match.index,
        'RENAME COLUMN',
        `${table}.${column}`,
        `${match[1]}.${match[2]}`,
        createdTables.has(table) || createdColumns.has(`${table}.${column}`)
      );
    }

    for (const match of sql.matchAll(
      new RegExp(
        String.raw`\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(${QUALIFIED})\s+RENAME\s+TO\s+(${IDENT})`,
        'gi'
      )
    )) {
      const table = normalizeName(match[1]);
      check(
        file,
        sql,
        match.index,
        'RENAME',
        table,
        match[0],
        createdTables.has(table)
      );
    }

    for (const match of sql.matchAll(
      new RegExp(
        String.raw`\bTRUNCATE\s+(?:TABLE\s+)?(?:ONLY\s+)?(${QUALIFIED})`,
        'gi'
      )
    )) {
      const table = normalizeName(match[1]);
      check(
        file,
        sql,
        match.index,
        'TRUNCATE',
        table,
        match[1],
        createdTables.has(table)
      );
    }
  }

  return { violations, created, waived };
}

function gitChangedFiles({ base, root }) {
  try {
    execFileSync('git', ['rev-parse', '--verify', `${base}^{commit}`], {
      stdio: 'pipe',
    });
  } catch {
    throw new Error(
      `no se pudo resolver la base "${base}" (¿fetch-depth 0 y origin/<base_ref> disponibles?)`
    );
  }

  const out = execFileSync(
    'git',
    ['diff', '--name-only', '--diff-filter=ACMR', `${base}...HEAD`, '--', root],
    { encoding: 'utf8' }
  );

  return out
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.endsWith('.sql'));
}

function readSql(filePath) {
  try {
    return readFileSync(filePath, 'utf8');
  } catch (error) {
    console.error(`❌ No se pudo leer ${filePath}: ${error.message}`);
    process.exit(1);
  }
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = value;
      i += 1;
    }
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const root = args.root || DEFAULT_ROOT;

  let filePaths = [];
  if (typeof args.files === 'string') {
    filePaths = args.files
      .split(',')
      .map((file) => file.trim())
      .filter(Boolean);
  } else {
    const base = args.base || 'origin/main';
    try {
      filePaths = gitChangedFiles({ base, root });
    } catch (error) {
      console.error(`❌ Guard de migraciones: ${error.message}`);
      process.exit(1);
    }
  }

  const files = [];
  for (const filePath of filePaths) {
    let isDirectory = false;
    try {
      isDirectory = statSync(filePath).isDirectory();
    } catch {
      isDirectory = false;
    }
    if (!isDirectory) {
      files.push({ path: filePath, sql: readSql(filePath) });
      continue;
    }

    // `--files` con un directorio: se expanden sus `*.sql` (tests y uso local).
    for (const entry of readdirSync(filePath)) {
      if (!entry.endsWith('.sql')) continue;
      const full = path.join(filePath, entry);
      files.push({ path: full, sql: readSql(full) });
    }
  }

  if (files.length === 0) {
    console.log('✅ Expand-only guard: el PR no toca migraciones SQL.');
    return;
  }

  const { violations, waived } = analyzeMigrations({ files });

  for (const entry of waived) {
    console.log(
      `ℹ️  ${entry.file}:${entry.line} ${entry.kind} ${entry.target} — ${entry.reason}`
    );
  }

  if (violations.length === 0) {
    console.log(
      `✅ Expand-only guard OK: ${files.length} migración(es) revisada(s), sin operaciones destructivas.`
    );
    return;
  }

  if (args['allow-destructive'] === true) {
    console.log(
      '::warning title=Migraciones destructivas aprobadas::El PR tiene la label `expand-approved`; se permiten operaciones destructivas (auditoría en el PR).'
    );
    for (const entry of violations) {
      console.log(
        `⚠️  ${entry.file}:${entry.line} ${entry.kind} ${entry.target} — ${entry.snippet}`
      );
    }
    return;
  }

  console.error(
    '❌ Expand-only guard FALLIDO: hay operaciones destructivas que romperían el código que sigue desplegado durante el deploy.'
  );
  for (const entry of violations) {
    console.error(
      `  - ${entry.file}:${entry.line} [${entry.kind}] ${entry.target} — ${entry.snippet}`
    );
  }
  console.error(
    '   Política: `docs/ci-cd/stage-6-db-migrations.md` §3. Override: un mantenedor aplica la label `expand-approved` al PR (no auto-servible por el autor).'
  );
  process.exit(1);
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  main();
}
