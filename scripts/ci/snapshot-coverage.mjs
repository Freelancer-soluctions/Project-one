#!/usr/bin/env node
/**
 * Snapshot coverage metric + ratchet gate (change
 * `ci-snapshot-test-optimization`).
 *
 * Enumera los ficheros `*.ui.test.jsx` de `apps/client/src` (excluyendo
 * `__tests__`, `__mocks__` y `__fixtures__`), detecta cuáles tienen snapshot
 * assertions y emite el porcentaje de componentes snapshotted.
 *
 * El ratchet floor vive versionado en este script. Si el porcentaje cae por
 * debajo, el gate falla e informa el déficit. Subir el floor exige un PR
 * revisado; bajarlo también.
 */
import {
  existsSync,
  readFileSync,
  readdirSync,
  mkdirSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Piso versionado (porcentaje sobre 100). No decrecer sin aprobación. */
export const SNAPSHOT_COVERAGE_FLOOR_PCT = 93.5;

const EXCLUDED_DIRS = new Set(['__tests__', '__mocks__', '__fixtures__']);
const ASSERTION_PATTERN =
  /toMatch(?:Inline|File)?Snapshot\s*\(|toMatchTableSnapshot\s*\(/;

function walkUiTests(dir, out) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      walkUiTests(full, out);
    } else if (entry.name.endsWith('.ui.test.jsx')) {
      out.push(full);
    }
  }
}

export function listUiTestFiles({
  root = repoRoot,
  srcDir = 'apps/client/src',
} = {}) {
  const base = join(root, srcDir);
  if (!existsSync(base)) return [];
  const out = [];
  walkUiTests(base, out);
  return (
    out
      .map((file) => relative(base, file).split(sep).join('/'))
      // `src/test/` contiene utilidades y tests de los propios matchers/serializers,
      // no componentes de la app: no cuentan para la métrica de cobertura.
      .filter((file) => !file.startsWith('test/'))
      .sort()
  );
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

export function hasSnapshotAssertion(source) {
  return ASSERTION_PATTERN.test(stripComments(source));
}

export function computeSnapshotCoverage({
  root = repoRoot,
  srcDir = 'apps/client/src',
} = {}) {
  const base = join(root, srcDir);
  const all = listUiTestFiles({ root, srcDir });
  const coveredFiles = [];
  const missingFiles = [];
  for (const file of all) {
    const source = readFileSync(join(base, file), 'utf8');
    if (hasSnapshotAssertion(source)) coveredFiles.push(file);
    else missingFiles.push(file);
  }
  const total = all.length;
  const covered = coveredFiles.length;
  const percent = total === 0 ? 0 : (covered / total) * 100;
  return { total, covered, percent, coveredFiles, missingFiles };
}

export function evaluateRatchet({
  percent,
  floor = SNAPSHOT_COVERAGE_FLOOR_PCT,
}) {
  const pass = percent + 1e-9 >= floor;
  return { pass, floor, deficit: pass ? 0 : floor - percent };
}

export function formatCoverageReport(result, ratchet) {
  const lines = [
    '### Snapshot coverage',
    '',
    `- Componentes con test UI: **${result.total}**`,
    `- Con snapshot assertions: **${result.covered}** (${result.percent.toFixed(2)}%)`,
    `- Ratchet floor: **${ratchet.floor.toFixed(2)}%**`,
    `- Estado: ${ratchet.pass ? 'PASS' : `FAIL (déficit ${ratchet.deficit.toFixed(2)}pp)`}`,
  ];
  if (result.missingFiles.length > 0) {
    lines.push('', 'Sin snapshot assertions:');
    for (const file of result.missingFiles) lines.push(`- \`${file}\``);
  }
  return lines.join('\n');
}

function parseArgs(argv) {
  const args = {
    root: repoRoot,
    floor: SNAPSHOT_COVERAGE_FLOOR_PCT,
    jsonOut: null,
    markdownOut: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--floor') args.floor = Number(argv[++i]);
    else if (arg === '--json-out') args.jsonOut = argv[++i];
    else if (arg === '--markdown-out') args.markdownOut = argv[++i];
    else if (arg === '--root') args.root = argv[++i];
  }
  return args;
}

function writeOut(filePath, content) {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, content);
}

export function runSnapshotCoverage({
  root = repoRoot,
  floor = SNAPSHOT_COVERAGE_FLOOR_PCT,
} = {}) {
  const result = computeSnapshotCoverage({ root });
  const ratchet = evaluateRatchet({ percent: result.percent, floor });
  return { result, ratchet };
}

const isMain =
  process.argv[1] &&
  import.meta.url ===
    new URL(`file:///${process.argv[1].replace(/\\/g, '/')}`).href;
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  if (!Number.isFinite(args.floor)) {
    console.error('snapshot-coverage: --floor debe ser numérico');
    process.exit(2);
  }
  const { result, ratchet } = runSnapshotCoverage({
    root: args.root,
    floor: args.floor,
  });
  const report = formatCoverageReport(result, ratchet);
  console.log(report);
  if (args.jsonOut) {
    writeOut(
      args.jsonOut,
      `${JSON.stringify({ ...result, floor: ratchet.floor, pass: ratchet.pass }, null, 2)}\n`
    );
  }
  if (args.markdownOut) writeOut(args.markdownOut, `${report}\n`);
  process.exit(ratchet.pass ? 0 : 1);
}
