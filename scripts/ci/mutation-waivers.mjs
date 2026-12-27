#!/usr/bin/env node

/**
 * Contador de waivers de mutation testing (change `ci-mutation-trend`, ADR-002).
 *
 * Un waiver es un comentario `Stryker disable` en el código fuente. La política
 * exige un motivo después de `:` (`// Stryker disable next-line Mutator: reason`);
 * un disable sin motivo es una violación fail-closed.
 *
 * Uso:
 *   node scripts/ci/mutation-waivers.mjs count --release v1.2.3
 *     [--out reports/mutation/waivers.json]
 *     [--summary reports/mutation/waivers-summary.md]
 *     [--root <path>] [--github-summary]
 *
 * Exit codes: 0 OK; 1 directivas sin motivo / error de IO; 2 uso inválido.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
export const DEFAULT_SOURCE_DIRS = ['apps/server/src', 'apps/server/tests'];
export const DEFAULT_WAIVERS_OUT = 'reports/mutation/waivers.json';
export const DEFAULT_WAIVERS_SUMMARY = 'reports/mutation/waivers-summary.md';

const SOURCE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
]);
const SKIP_DIRS = new Set([
  'node_modules',
  'coverage',
  'reports',
  'dist',
  '.stryker-tmp',
  '.git',
]);

class CliError extends Error {
  constructor(message, exitCode = 2) {
    super(message);
    this.exitCode = exitCode;
  }
}

function normalizePath(filePath) {
  return path.posix
    .normalize(String(filePath).replaceAll('\\', '/'))
    .replace(/^\.\//, '');
}

/**
 * Extrae directivas `Stryker disable` de una línea de comentario. Devuelve
 * `null` si la línea no contiene una directiva. El motivo es obligatorio.
 */
export function parseWaiverLine(line, file = '<inline>', lineNumber = 1) {
  const text = String(line ?? '');
  const lineComment = text.indexOf('//');
  const blockComment = text.indexOf('/*');
  const starts = [lineComment, blockComment].filter((index) => index >= 0);
  if (starts.length === 0) return null;
  const commentStart = Math.min(...starts);
  const comment = text.slice(commentStart);
  const match = /Stryker\s+disable\b([^\r\n]*)/.exec(comment);
  if (!match) return null;
  let rest = match[1].trim();
  // Elimina el cierre de comentario de bloque y comentarios finales simples.
  rest = rest.replace(/\*\/\s*$/, '').trim();
  const colon = rest.indexOf(':');
  const spec = (colon === -1 ? rest : rest.slice(0, colon)).trim();
  const reason = colon === -1 ? '' : rest.slice(colon + 1).trim();
  return {
    file: normalizePath(file),
    line: lineNumber,
    spec,
    reason,
    valid: reason !== '',
  };
}

/** Escanea un contenido y devuelve directivas válidas y violaciones. */
export function findWaiversInContent(content, file = '<content>') {
  const entries = [];
  const violations = [];
  const lines = String(content ?? '').split(/\r?\n/);
  lines.forEach((line, index) => {
    const parsed = parseWaiverLine(line, file, index + 1);
    if (!parsed) return;
    if (parsed.valid) entries.push(parsed);
    else violations.push(parsed);
  });
  return { entries, violations };
}

function walkSourceFiles(root, relativeDirs) {
  const files = [];
  const visit = (dir) => {
    if (!fs.existsSync(dir)) return;
    const stat = fs.statSync(dir);
    if (!stat.isDirectory()) return;
    for (const entry of fs
      .readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        visit(path.join(dir, entry.name));
      } else if (
        entry.isFile() &&
        SOURCE_EXTENSIONS.has(path.extname(entry.name)) &&
        !entry.name.endsWith('.d.ts')
      ) {
        files.push(path.join(dir, entry.name));
      }
    }
  };
  for (const relative of relativeDirs) {
    visit(path.resolve(root, relative));
  }
  return files;
}

/**
 * Cuenta waivers en los directorios fuente. Fail-closed: un `Stryker disable`
 * sin motivo queda en `violations` y `ok` es false.
 */
export function countWaivers({
  root = ROOT,
  release = 'unknown',
  sourceDirs = DEFAULT_SOURCE_DIRS,
  now = new Date().toISOString(),
} = {}) {
  const entries = [];
  const violations = [];
  const files = walkSourceFiles(root, sourceDirs);
  for (const absolute of files) {
    const relative = normalizePath(path.relative(root, absolute));
    const parsed = findWaiversInContent(
      fs.readFileSync(absolute, 'utf8'),
      relative
    );
    entries.push(...parsed.entries.map((entry) => ({ ...entry, release })));
    violations.push(
      ...parsed.violations.map((entry) => ({ ...entry, release }))
    );
  }
  return {
    version: 1,
    kind: 'mutation-waiver-count',
    release: String(release || 'unknown'),
    generatedAt: now,
    total: entries.length + violations.length,
    valid: entries.length,
    invalid: violations.length,
    ok: violations.length === 0,
    filesScanned: files.length,
    entries,
    violations,
  };
}

function escapeCell(value) {
  return String(value).replace(/\|/g, '\\|');
}

export function renderWaiverSummary(report) {
  const lines = [
    `## Mutation waivers — release ${report.release}`,
    '',
    `- **Total Stryker disable directives:** ${report.total}`,
    `- **With reason (valid):** ${report.valid}`,
    `- **Without reason (violations):** ${report.invalid}`,
    `- **Files scanned:** ${report.filesScanned}`,
    `- **Generated:** ${report.generatedAt}`,
  ];
  if (report.entries.length > 0) {
    lines.push(
      '',
      `### Waivers (${report.entries.length})`,
      '',
      '| File | Line | Mutator(s) | Reason |',
      '| --- | --- | --- | --- |'
    );
    for (const entry of report.entries) {
      lines.push(
        `| ${escapeCell(entry.file)} | ${entry.line} | ${escapeCell(entry.spec)} | ${escapeCell(entry.reason)} |`
      );
    }
  }
  if (report.violations.length > 0) {
    lines.push(
      '',
      `### Violations — missing reason (${report.violations.length})`,
      '',
      '| File | Line | Directive |',
      '| --- | --- | --- |'
    );
    for (const entry of report.violations) {
      lines.push(
        `| ${escapeCell(entry.file)} | ${entry.line} | Stryker disable ${escapeCell(entry.spec)} |`
      );
    }
    lines.push(
      '',
      'A `Stryker disable` comment without a reason is not a valid waiver. Add `: <reason>` and open a reviewed PR.'
    );
  }
  return `${lines.join('\n')}\n`;
}

function parseArgs(argv) {
  const options = {
    command: argv[0] && !argv[0].startsWith('--') ? argv[0] : 'count',
    release: process.env.RELEASE_TAG || '',
    out: DEFAULT_WAIVERS_OUT,
    summary: DEFAULT_WAIVERS_SUMMARY,
    root: ROOT,
    githubSummary: false,
  };
  const args = options.command === argv[0] ? argv.slice(1) : argv;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--github-summary') {
      options.githubSummary = true;
      continue;
    }
    const eq = arg.indexOf('=');
    const name = eq >= 0 ? arg.slice(0, eq) : arg;
    const value = eq >= 0 ? arg.slice(eq + 1) : args[++index];
    if (value === undefined || value === '') {
      throw new CliError(`missing value for ${name}`);
    }
    if (name === '--release') options.release = value;
    else if (name === '--out') options.out = value;
    else if (name === '--summary') options.summary = value;
    else if (name === '--root') options.root = path.resolve(value);
    else throw new CliError(`unknown option: ${arg}`);
  }
  if (!['count'].includes(options.command)) {
    throw new CliError(
      'Usage: node scripts/ci/mutation-waivers.mjs count [options]'
    );
  }
  return options;
}

function writeText(filePath, contents) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents);
}

function main() {
  try {
    const options = parseArgs(process.argv.slice(2));
    const report = countWaivers({
      root: options.root,
      release: options.release || 'unknown',
    });
    const outPath = path.resolve(options.out);
    const summaryPath = path.resolve(options.summary);
    const summary = renderWaiverSummary(report);
    writeText(outPath, `${JSON.stringify(report, null, 2)}\n`);
    writeText(summaryPath, summary);
    if (options.githubSummary && process.env.GITHUB_STEP_SUMMARY) {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
    }
    console.log(summary);
    process.exitCode = report.ok ? 0 : 1;
  } catch (error) {
    const exitCode = error instanceof CliError ? error.exitCode : 1;
    console.error(
      error instanceof CliError ? error.message : `❌ ${error.message}`
    );
    process.exitCode = exitCode;
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
