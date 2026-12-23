#!/usr/bin/env node

/**
 * Sharding opcional del full sweep de mutation testing (change
 * `ci-mutation-sharding`).
 *
 * ADVISORY y opt-in: solo se activa con >1 shard si el piloto
 * (`ci-mutation-testing` task 1.11) muestra runtime > presupuesto. Por defecto
 * usa 1 shard, así el presupuesto mensual del nightly no cambia. El plan
 * reparte los critical paths del workspace server en shards balanceados y los
 * expone como matriz de GitHub Actions (`fromJSON`). Cada job de la matriz
 * ejecuta Stryker con `--mutate file:1-fin` (rango de líneas completo del
 * fichero) y escribe su reporte JSON aislado bajo
 * `reports/mutation/shards/shard-N/`. El merge es custom (Stryker no trae
 * comando oficial) y fail-closed: un reporte faltante, corrupto o duplicado
 * se clasifica como incompleto (tool-failure), nunca como regresión de score.
 *
 * Usage:
 *   node scripts/ci/mutation-sharding.mjs plan [--shards 1]
 *     [--out reports/mutation/shards-plan.json] [--github-output <path>]
 *   node scripts/ci/mutation-sharding.mjs run --shard 1 --shards 1
 *     [--config .config/stryker.config.mjs] [--report-dir <path>]
 *   node scripts/ci/mutation-sharding.mjs dry-run
 *     [--config .config/stryker.config.mjs]
 *   node scripts/ci/mutation-sharding.mjs merge --shards 1
 *     [--shards-dir reports/mutation/shards]
 *     [--out reports/mutation/mutation.json]
 *     [--summary reports/mutation/shard-merge-summary.md]
 *     [--github-summary]
 *   node scripts/ci/mutation-sharding.mjs verify
 *
 * Exit codes:
 *   0  ok / merge completo / verify PASS
 *   1  merge incompleto / fallo de Stryker / verify FAIL
 *   2  uso o IO inválido
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  mutationExcludeGlobs,
  readQuarantineEntries,
} from './quarantine-exclude.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const CRITICAL_PATHS_FILE = '.coverage-critical-paths.json';
const WORKFLOW_PATH = '.github/workflows/coverage-mutation-nightly.yml';
const DOC_PATH = 'docs/ci-cd/mutation-sharding.md';
const TRACEABILITY_PATH = 'docs/traceability/ci-mutation-sharding.md';
const PIPELINE_PATH = 'docs/ci-cd/ci-cd-pipeline-empresarial.md';
export const DEFAULT_SHARDS = 1;
export const MAX_SHARDS = 8;
export const DEFAULT_CONFIG = '.config/stryker.config.mjs';
export const DEFAULT_INCREMENTAL_FILE =
  'reports/mutation/stryker-incremental.json';
export const DEFAULT_QUARANTINE_FILE = '.github/flaky-quarantine.yml';
export const DEFAULT_SHARDS_DIR = 'reports/mutation/shards';
export const DEFAULT_PLAN_FILE = 'reports/mutation/shards-plan.json';
export const DEFAULT_MERGED_REPORT = 'reports/mutation/mutation.json';
export const DEFAULT_SUMMARY = 'reports/mutation/shard-merge-summary.md';
export const PIPELINE_MARK = 'ci-mutation-sharding [ADVISORY] (exists)';

class CliError extends Error {
  constructor(message, exitCode = 2) {
    super(message);
    this.exitCode = exitCode;
  }
}

function normalizeRepoPath(filePath) {
  return path.posix
    .normalize(String(filePath).replaceAll('\\', '/'))
    .replace(/^\.\//, '');
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Carga los ficheros mutables del workspace server desde el inventario
 * versionado de critical paths. Fail-closed si falta el inventario o no hay
 * ficheros server.
 */
export function loadShardFiles(
  root = ROOT,
  inventoryPath = CRITICAL_PATHS_FILE
) {
  const abs = path.resolve(root, inventoryPath);
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch (error) {
    throw new Error(
      `cannot read shard inventory ${inventoryPath}: ${error.message}`
    );
  }
  if (!raw || !Array.isArray(raw.paths)) {
    throw new Error(`${inventoryPath} must contain a paths array`);
  }
  const files = new Set();
  for (const entry of raw.paths) {
    if (
      !entry ||
      entry.workspace !== 'server' ||
      typeof entry.path !== 'string' ||
      !entry.path
    ) {
      continue;
    }
    const normalized = path.posix.normalize(
      normalizeRepoPath(`apps/server/${entry.path}`)
    );
    if (normalized.startsWith('../') || path.posix.isAbsolute(normalized)) {
      throw new Error(`invalid shard path in inventory: ${entry.path}`);
    }
    files.add(normalized);
  }
  if (files.size === 0) {
    throw new Error(`${inventoryPath} has no mutable server files`);
  }
  return [...files].sort();
}

/** Valida el número de shards (entero entre 1 y MAX_SHARDS). */
export function parseShardCount(value = DEFAULT_SHARDS) {
  const count = Number(value);
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > MAX_SHARDS ||
    String(value).trim() === ''
  ) {
    throw new CliError(
      `shards debe ser un entero entre 1 y ${MAX_SHARDS} (recibido: ${String(value)})`
    );
  }
  return count;
}

/** Última línea con contenido del fichero, para el rango `file:1-fin`. */
export function fileLineCount(root, file, lineCounts = null) {
  if (isPlainObject(lineCounts) && lineCounts[file] !== undefined) {
    const count = Number(lineCounts[file]);
    if (!Number.isInteger(count) || count < 1) {
      throw new Error(`invalid line count for ${file}: ${lineCounts[file]}`);
    }
    return count;
  }
  const abs = path.resolve(root, file);
  let text;
  try {
    text = fs.readFileSync(abs, 'utf8');
  } catch (error) {
    throw new Error(`cannot read mutable file ${file}: ${error.message}`);
  }
  if (text === '') return 1;
  const lines = text.split(/\r?\n/);
  while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return Math.max(1, lines.length);
}

/**
 * Reparte los ficheros mutables en shards balanceados (round-robin sobre la
 * lista ordenada). Cada shard expone patrones Stryker `file:1-fin`.
 */
export function buildShardPlan({
  root = ROOT,
  inventoryPath = CRITICAL_PATHS_FILE,
  shards = DEFAULT_SHARDS,
  files,
  lineCounts = null,
  now = new Date().toISOString(),
} = {}) {
  const requestedShards = parseShardCount(shards);
  const list = (files ?? loadShardFiles(root, inventoryPath))
    .map((file) => normalizeRepoPath(file))
    .filter(Boolean)
    .sort();
  const unique = [...new Set(list)];
  if (unique.length === 0) {
    throw new Error('no hay ficheros mutables para shardear: fail-closed');
  }
  const shardCount = Math.min(requestedShards, unique.length);
  const buckets = Array.from({ length: shardCount }, () => []);
  unique.forEach((file, index) => {
    buckets[index % shardCount].push(file);
  });
  const shardEntries = buckets.map((bucketFiles, index) => {
    const patterns = bucketFiles.map((file) => {
      const end = fileLineCount(root, file, lineCounts);
      return `${file}:1-${end}`;
    });
    return {
      id: `shard-${index + 1}`,
      index: index + 1,
      files: bucketFiles,
      patterns,
      mutate: patterns.join(','),
    };
  });
  return {
    version: 1,
    generatedAt: now,
    requestedShards,
    shardCount,
    totalFiles: unique.length,
    totalPatterns: shardEntries.reduce(
      (sum, shard) => sum + shard.patterns.length,
      0
    ),
    shards: shardEntries,
  };
}

/** Matriz compacta para GitHub Actions (`matrix: ${{ fromJSON(...) }}`). */
export function buildGithubMatrix(plan) {
  if (!isPlainObject(plan) || !Array.isArray(plan.shards)) {
    throw new Error('invalid shard plan');
  }
  if (plan.shards.length === 0 || !Number.isInteger(plan.shardCount)) {
    throw new Error('shard plan has no shards');
  }
  return {
    include: plan.shards.map((shard) => ({
      shard: shard.index,
      shardCount: plan.shardCount,
    })),
  };
}

/**
 * Args de Stryker para un shard:
 * `run <config> --incremental --incrementalFile <file> [--force] --mutate ...`.
 * `--force` solo se añade en full-force (domingo, invalidación o dispatch).
 */
export function buildShardStrykerArgs(
  shard,
  configPath = DEFAULT_CONFIG,
  { forceFull = false, incrementalFile = DEFAULT_INCREMENTAL_FILE } = {}
) {
  if (!isPlainObject(shard)) {
    throw new Error('invalid shard');
  }
  if (typeof incrementalFile !== 'string' || incrementalFile.trim() === '') {
    throw new Error('invalid incremental file');
  }
  const patterns = Array.isArray(shard.patterns)
    ? shard.patterns
    : typeof shard.mutate === 'string'
      ? shard.mutate.split(',')
      : [];
  if (patterns.length === 0) {
    throw new Error('shard has no mutate ranges');
  }
  for (const pattern of patterns) {
    if (
      typeof pattern !== 'string' ||
      pattern.includes(',') ||
      !/^[^:\s]+:\d+-\d+$/.test(pattern)
    ) {
      throw new Error(`invalid shard mutate pattern: ${String(pattern)}`);
    }
  }
  return [
    'run',
    configPath,
    '--incremental',
    '--incrementalFile',
    incrementalFile,
    ...(forceFull ? ['--force'] : []),
    '--mutate',
    patterns.join(','),
  ];
}

/** Args de Stryker para el dry-run obligatorio previo a mutar. */
export function buildDryRunStrykerArgs(
  configPath = DEFAULT_CONFIG,
  incrementalFile = DEFAULT_INCREMENTAL_FILE
) {
  if (typeof incrementalFile !== 'string' || incrementalFile.trim() === '') {
    throw new Error('invalid incremental file');
  }
  return [
    'run',
    configPath,
    '--incremental',
    '--incrementalFile',
    incrementalFile,
    '--dryRunOnly',
  ];
}

/**
 * Deriva las exclusiones de quarantine (Stage 4) para el run de mutation,
 * delegando el parseo/validación en `scripts/ci/quarantine-exclude.mjs`.
 * Fichero ausente -> []; fichero mal formado -> throw (fail-closed).
 */
export function resolveMutationQuarantineExcludes({
  root = ROOT,
  quarantineFile = DEFAULT_QUARANTINE_FILE,
} = {}) {
  const abs = path.resolve(root, quarantineFile);
  return mutationExcludeGlobs(readQuarantineEntries(abs));
}

function toRelativePosix(root, absolutePath) {
  const relative = normalizeRepoPath(path.relative(root, absolutePath));
  return relative.startsWith('..') ? normalizeRepoPath(absolutePath) : relative;
}

/**
 * Genera una config de Stryker por shard que hereda la base y aísla los
 * reportes JSON/HTML en el directorio del shard.
 */
export function renderShardConfig({
  root = ROOT,
  configPath = DEFAULT_CONFIG,
  shard,
  reportDir,
} = {}) {
  if (!isPlainObject(shard) || !Array.isArray(shard.patterns)) {
    throw new Error('invalid shard for config');
  }
  const absBaseConfig = path.resolve(root, configPath);
  if (!fs.existsSync(absBaseConfig)) {
    throw new Error(`Stryker config not found: ${configPath}`);
  }
  const absReportDir = path.resolve(root, reportDir);
  const jsonFile = toRelativePosix(
    root,
    path.join(absReportDir, 'mutation.json')
  );
  const htmlFile = toRelativePosix(root, path.join(absReportDir, 'index.html'));
  const configFile = path.join(
    absReportDir,
    `stryker.${shard.id || `shard-${shard.index}`}.config.mjs`
  );
  const baseUrl = pathToFileURL(absBaseConfig).href;
  const contents = [
    `import baseConfig from ${JSON.stringify(baseUrl)};`,
    '',
    '/** Config generada por ci-mutation-sharding: no editar a mano. */',
    'export default {',
    '  ...baseConfig,',
    `  mutate: ${JSON.stringify(shard.patterns)},`,
    `  jsonReporter: { fileName: ${JSON.stringify(jsonFile)} },`,
    `  htmlReporter: { fileName: ${JSON.stringify(htmlFile)} },`,
    '};',
    '',
  ].join('\n');
  fs.mkdirSync(absReportDir, { recursive: true });
  fs.writeFileSync(configFile, contents);
  return {
    configFile: toRelativePosix(root, configFile),
    absoluteConfigFile: configFile,
    reportFile: jsonFile,
    htmlFile,
    absoluteReportFile: path.join(absReportDir, 'mutation.json'),
  };
}

/** Ejecuta Stryker para un shard concreto (spawn sin shell). */
export function runShard({
  root = ROOT,
  configPath = DEFAULT_CONFIG,
  shard,
  shards = DEFAULT_SHARDS,
  reportDir,
  forceFull = false,
  quarantineFile = DEFAULT_QUARANTINE_FILE,
  spawn = spawnSync,
  nodePath = process.execPath,
  strykerBin = path.resolve(
    root,
    'node_modules/@stryker-mutator/core/bin/stryker.js'
  ),
} = {}) {
  const plan = buildShardPlan({ root, shards });
  const index = Number(shard);
  const selected = plan.shards.find((entry) => entry.index === index);
  if (!selected) {
    throw new Error(
      `shard inválido: ${String(shard)} (esperado 1..${plan.shardCount})`
    );
  }
  const dir = reportDir || path.join(DEFAULT_SHARDS_DIR, selected.id);
  const generated = renderShardConfig({
    root,
    configPath,
    shard: selected,
    reportDir: dir,
  });
  const args = buildShardStrykerArgs(selected, generated.configFile, {
    forceFull,
  });
  const excludes = resolveMutationQuarantineExcludes({
    root,
    quarantineFile,
  });
  const result = spawn(nodePath, [strykerBin, ...args], {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      MUTATION_QUARANTINE_EXCLUDES: JSON.stringify(excludes),
      FORCE_FULL: forceFull ? 'true' : 'false',
    },
  });
  const status = typeof result?.status === 'number' ? result.status : 1;
  const output = {
    shard: selected.index,
    shardCount: plan.shardCount,
    id: selected.id,
    files: selected.files,
    patterns: selected.patterns,
    args,
    forceFull,
    quarantineExcludes: excludes,
    status,
    reportFile: generated.reportFile,
    configFile: generated.configFile,
  };
  if (result?.error) {
    return { ...output, error: result.error.message };
  }
  return output;
}

/**
 * Dry run de Stryker (`--dryRunOnly`): valida el setup (sandbox + suite
 * unitaria) sin lanzar mutantes. Se ejecuta como gate obligatorio antes de los
 * shards de mutación. Aplica las mismas exclusiones de quarantine que el run.
 */
export function runDryRun({
  root = ROOT,
  configPath = DEFAULT_CONFIG,
  quarantineFile = DEFAULT_QUARANTINE_FILE,
  spawn = spawnSync,
  nodePath = process.execPath,
  strykerBin = path.resolve(
    root,
    'node_modules/@stryker-mutator/core/bin/stryker.js'
  ),
} = {}) {
  const excludes = resolveMutationQuarantineExcludes({
    root,
    quarantineFile,
  });
  const args = buildDryRunStrykerArgs(configPath);
  const result = spawn(nodePath, [strykerBin, ...args], {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      MUTATION_QUARANTINE_EXCLUDES: JSON.stringify(excludes),
    },
  });
  const status = typeof result?.status === 'number' ? result.status : 1;
  const output = {
    args,
    quarantineExcludes: excludes,
    status,
  };
  if (result?.error) {
    return { ...output, error: result.error.message };
  }
  return output;
}

function summarizeReportShards(reports) {
  return reports.map(({ id, report }) => {
    let fileCount = 0;
    let mutantCount = 0;
    for (const entry of Object.values(report.files)) {
      fileCount += 1;
      mutantCount += Array.isArray(entry?.mutants) ? entry.mutants.length : 0;
    }
    return { id, fileCount, mutantCount };
  });
}

function renderMergeSummary(result) {
  const lines = ['## Mutation sharding merge', ''];
  if (!result.ok) {
    lines.push(
      `- **Verdict:** incomplete — ${result.errors.length} error(s) across ${result.shardCount} shard(s)`,
      '- **Not a regression:** an incomplete merge is a tool failure; baseline evaluation classifies it as tool-failure, never as a score drop.',
      `- **Shards expected:** ${result.shardCount}`,
      '',
      '### Errors',
      ''
    );
    for (const error of result.errors) {
      lines.push(`- ${error}`);
    }
    return `${lines.join('\n')}\n`;
  }
  lines.push(
    `- **Verdict:** complete — ${result.shardCount} shard report(s) merged`,
    `- **Files:** ${result.fileCount} (disjoint across shards)`,
    `- **Mutants:** ${result.mutantCount}`,
    `- **Shards:** ${result.shards.map((shard) => `${shard.id} (${shard.fileCount} files, ${shard.mutantCount} mutants)`).join(', ')}`
  );
  return `${lines.join('\n')}\n`;
}

/**
 * Merge custom de reportes JSON de Stryker. Fail-closed:
 *   - falta un shard, JSON inválido o sin `files` objeto → incompleto;
 *   - un fichero aparece en más de un shard → incompleto (evita doble conteo);
 *   - `report` es null cuando incompleto (nunca un reporte parcial que parezca
 *     completo y provoque un falso "regression" en baseline).
 */
export function mergeShardReports({
  root = ROOT,
  shards = DEFAULT_SHARDS,
  shardsDir = DEFAULT_SHARDS_DIR,
  now = new Date().toISOString(),
} = {}) {
  const shardCount = parseShardCount(shards);
  const absDir = path.resolve(root, shardsDir);
  const errors = [];
  const reports = [];
  for (let index = 1; index <= shardCount; index += 1) {
    const id = `shard-${index}`;
    const reportPath = path.join(absDir, id, 'mutation.json');
    const relative = toRelativePosix(root, reportPath);
    if (!fs.existsSync(reportPath)) {
      errors.push(`missing report for ${id}: ${relative}`);
      continue;
    }
    let report;
    try {
      report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
    } catch (error) {
      errors.push(`invalid JSON for ${id} (${relative}): ${error.message}`);
      continue;
    }
    if (!isPlainObject(report) || !isPlainObject(report.files)) {
      errors.push(`invalid report for ${id} (${relative}): missing files`);
      continue;
    }
    for (const [file, entry] of Object.entries(report.files)) {
      if (!isPlainObject(entry)) {
        errors.push(`invalid file entry ${file} in ${id}`);
      }
    }
    reports.push({ id, report });
  }

  const seen = new Map();
  for (const { id, report } of reports) {
    for (const file of Object.keys(report.files)) {
      if (seen.has(file)) {
        errors.push(
          `duplicate file ${file} in ${seen.get(file)} and ${id} (fail-closed)`
        );
      } else {
        seen.set(file, id);
      }
    }
  }

  if (errors.length > 0) {
    const result = {
      ok: false,
      verdict: 'incomplete',
      shardCount,
      errors,
      report: null,
      fileCount: 0,
      mutantCount: 0,
      shards: reports.length > 0 ? summarizeReportShards(reports) : [],
    };
    result.summary = renderMergeSummary(result);
    return result;
  }

  const base = reports[0].report;
  const files = {};
  for (const file of [...seen.keys()].sort()) {
    const shardId = seen.get(file);
    const source = reports.find((entry) => entry.id === shardId)?.report;
    files[file] = source.files[file];
  }
  const report = {
    ...(base.schemaVersion !== undefined
      ? { schemaVersion: base.schemaVersion }
      : {}),
    ...(base.projectRoot !== undefined
      ? { projectRoot: base.projectRoot }
      : {}),
    ...(base.thresholds !== undefined ? { thresholds: base.thresholds } : {}),
    files,
    sharding: {
      strategy: 'matrix',
      customMerge: true,
      mergedAt: now,
      shardCount,
      shards: reports.map(({ id }) => id),
    },
  };
  const shardSummaries = summarizeReportShards(reports);
  const result = {
    ok: true,
    verdict: 'complete',
    shardCount,
    errors: [],
    report,
    fileCount: Object.keys(files).length,
    mutantCount: shardSummaries.reduce(
      (sum, shard) => sum + shard.mutantCount,
      0
    ),
    shards: shardSummaries,
  };
  result.summary = renderMergeSummary(result);
  return result;
}

/** Verificación offline fail-closed del change (workflow, script, docs). */
export function verifyMutationSharding({ root = ROOT } = {}) {
  const read = (relative) => {
    const file = path.resolve(root, relative);
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  };
  const checks = [];
  const add = (name, ok, detail = '') =>
    checks.push({ name, ok: Boolean(ok), detail });

  const workflow = read(WORKFLOW_PATH);
  const workflowText = workflow ?? '';
  const script = read('scripts/ci/mutation-sharding.mjs') ?? '';
  const doc = read(DOC_PATH) ?? '';
  const traceability = read(TRACEABILITY_PATH) ?? '';
  const pipeline = read(PIPELINE_PATH) ?? '';

  add('workflow exists', workflow !== null, WORKFLOW_PATH);
  add(
    'schedule and workflow_dispatch triggers present',
    /(^|\n)\s*schedule:\s*(\n|$)/.test(workflowText) &&
      /(^|\n)\s*workflow_dispatch:\s*(\n|$)/.test(workflowText),
    'nightly + on-demand'
  );
  add(
    'shard-plan job emits matrix output via plan script',
    workflowText.includes('scripts/ci/mutation-sharding.mjs plan') &&
      workflowText.includes('--github-output') &&
      /outputs:[\s\S]*?matrix:\s*\$\{\{\s*steps\.plan\.outputs\.matrix\s*\}\}/.test(
        workflowText
      ),
    'shard-plan outputs.matrix'
  );
  add(
    'matrix job consumes fromJSON matrix',
    /matrix:\s*\$\{\{\s*fromJSON\(needs\.shard-plan\.outputs\.matrix\)\s*\}\}/.test(
      workflowText
    ) && workflowText.includes('scripts/ci/mutation-sharding.mjs run'),
    'strategy.matrix fromJSON'
  );
  add(
    'shard jobs use --mutate file:start-end',
    script.includes("'--mutate'") &&
      script.includes('patterns.join') &&
      /:\s?1-\$\{end\}/.test(script),
    'buildShardStrykerArgs'
  );
  add(
    'shard artifacts uploaded and downloaded for merge',
    workflowText.includes('name: mutation-shard-${{ matrix.shard }}') &&
      workflowText.includes('pattern: mutation-shard-*') &&
      workflowText.includes('merge-multiple: true'),
    'per-shard artifacts'
  );
  add(
    'merge job is fail-closed and feeds baseline',
    workflowText.includes('scripts/ci/mutation-sharding.mjs merge') &&
      workflowText.includes('npm run mutation:baseline') &&
      script.includes("verdict: 'incomplete'") &&
      script.includes('Not a regression'),
    'custom JSON merge + mutation-baseline'
  );
  add(
    'sharding is opt-in (default 1 shard) until pilot',
    script.includes(`DEFAULT_SHARDS = ${DEFAULT_SHARDS}`) &&
      workflowText.includes("|| '1'"),
    'conditional task 1.1'
  );
  const compactWorkflow = workflowText.replace(/\s+/g, ' ');
  const deadManNeedsMatch = compactWorkflow.match(
    /dead-man-ping: needs: \[([^\]]*)\]/
  );
  const deadManNeeds = deadManNeedsMatch
    ? deadManNeedsMatch[1]
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
        .sort()
    : [];
  const expectedDeadManNeeds = [
    'mutation-dry-run',
    'mutation-merge',
    'mutation-shard',
    'record-last-run',
    'shard-plan',
  ];
  add(
    'dead-man heartbeat needs all mutation jobs',
    JSON.stringify(deadManNeeds) === JSON.stringify(expectedDeadManNeeds),
    'dead-man-ping'
  );
  add(
    'doc exists with merge/opt-in semantics',
    doc.includes('ADVISORY') &&
      doc.includes('--mutate file:start-end') &&
      doc.includes('fromJSON') &&
      doc.includes('fail-closed') &&
      doc.includes('regresión') &&
      doc.includes('pendiente'),
    DOC_PATH
  );
  add(
    'traceability exists',
    traceability.includes('ci-mutation-sharding') &&
      traceability.includes('scripts/ci/mutation-sharding.mjs') &&
      traceability.includes('scripts/ci/mutation-sharding.test.mjs'),
    TRACEABILITY_PATH
  );
  add(
    'pipeline marker present',
    pipeline.includes(PIPELINE_MARK),
    PIPELINE_PATH
  );

  const failures = checks.filter((check) => !check.ok);
  return {
    kind: 'ci-mutation-sharding-verify',
    ok: failures.length === 0,
    checks,
    failures: failures.map((check) => check.name),
  };
}

function parseArgs(argv, { values = [], booleans = [] } = {}) {
  const options = {};
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    const eq = arg.indexOf('=');
    const name = eq >= 0 ? arg.slice(0, eq) : arg;
    const inline = eq >= 0 ? arg.slice(eq + 1) : undefined;
    if (booleans.includes(name)) {
      if (inline !== undefined) {
        throw new CliError(`${name} does not take a value`);
      }
      options[name.slice(2)] = true;
      continue;
    }
    if (!values.includes(name)) {
      throw new CliError(`unknown option: ${arg}`);
    }
    const value = inline !== undefined ? inline : argv[++index];
    if (value === undefined || value === '') {
      throw new CliError(`missing value for ${name}`);
    }
    options[name.slice(2)] = value;
  }
  return options;
}

function writeText(filePath, contents) {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, contents);
  } catch (error) {
    throw new CliError(`cannot write ${filePath}: ${error.message}`);
  }
}

function appendGithubSummary(text) {
  if (!process.env.GITHUB_STEP_SUMMARY) return;
  try {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, text);
  } catch (error) {
    throw new CliError(`cannot append step summary: ${error.message}`);
  }
}

function commandPlan(argv) {
  const options = parseArgs(argv, {
    values: ['--shards', '--out', '--github-output'],
  });
  const plan = buildShardPlan({
    shards: options.shards === undefined ? DEFAULT_SHARDS : options.shards,
  });
  const matrix = buildGithubMatrix(plan);
  const json = `${JSON.stringify(plan, null, 2)}\n`;
  if (options.out) {
    writeText(path.resolve(options.out), json);
  } else {
    process.stdout.write(json);
  }
  if (options['github-output']) {
    try {
      fs.appendFileSync(
        path.resolve(options['github-output']),
        `matrix=${JSON.stringify(matrix)}\nshards=${plan.shardCount}\n`
      );
    } catch (error) {
      throw new CliError(
        `cannot append github output ${options['github-output']}: ${error.message}`
      );
    }
  }
  console.log(
    `Mutation sharding plan: ${plan.shardCount} shard(s), ${plan.totalFiles} file(s)`
  );
}

function commandRun(argv) {
  const options = parseArgs(argv, {
    values: ['--shard', '--shards', '--config', '--report-dir'],
  });
  if (options.shard === undefined) {
    throw new CliError('run requires --shard <n>');
  }
  if (options.shards === undefined) {
    throw new CliError('run requires --shards <n>');
  }
  const forceFull = ['true', '1'].includes(
    String(process.env.FORCE_FULL ?? '').toLowerCase()
  );
  const result = runShard({
    configPath: options.config || DEFAULT_CONFIG,
    shard: options.shard,
    shards: options.shards,
    reportDir: options['report-dir'],
    forceFull,
  });
  if (result.error) {
    console.error(`Mutation shard failed: ${result.error}`);
  }
  console.log(
    `Mutation shard ${result.shard}/${result.shardCount}: ${result.files.length} file(s), forceFull=${result.forceFull}, status=${result.status}`
  );
  process.exitCode = result.status;
}

function commandDryRun(argv) {
  const options = parseArgs(argv, { values: ['--config'] });
  const result = runDryRun({
    configPath: options.config || DEFAULT_CONFIG,
  });
  if (result.error) {
    console.error(`Mutation dry run failed: ${result.error}`);
  }
  console.log(
    `Mutation dry run: ${result.quarantineExcludes.length} quarantine exclusion(s), status=${result.status}`
  );
  process.exitCode = result.status;
}

function commandMerge(argv) {
  const options = parseArgs(argv, {
    values: ['--shards', '--shards-dir', '--out', '--summary'],
    booleans: ['--github-summary'],
  });
  if (options.shards === undefined) {
    throw new CliError('merge requires --shards <n>');
  }
  const outPath = path.resolve(
    options.out || path.join(ROOT, DEFAULT_MERGED_REPORT)
  );
  const summaryPath = path.resolve(
    options.summary || path.join(ROOT, DEFAULT_SUMMARY)
  );
  const result = mergeShardReports({
    shards: options.shards,
    shardsDir: options['shards-dir'] || DEFAULT_SHARDS_DIR,
  });
  if (result.ok) {
    writeText(outPath, `${JSON.stringify(result.report, null, 2)}\n`);
  } else if (fs.existsSync(outPath)) {
    // Fail-closed: un merge incompleto nunca deja un reporte viejo/parcial que
    // el baseline pueda confundir con un score real.
    fs.rmSync(outPath);
  }
  writeText(summaryPath, result.summary);
  if (options['github-summary']) appendGithubSummary(result.summary);
  console.log(result.summary);
  if (!result.ok) {
    console.error(
      `Mutation sharding merge incomplete: ${result.errors.join('; ')}`
    );
    process.exitCode = 1;
    return;
  }
  process.exitCode = 0;
}

function commandVerify(argv) {
  parseArgs(argv, {});
  const result = verifyMutationSharding();
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) {
    console.error(
      `Mutation sharding verify FAIL: ${result.failures.join(', ')}`
    );
    process.exitCode = 1;
    return;
  }
  console.log('Mutation sharding verify PASS');
  process.exitCode = 0;
}

function main() {
  const [command, ...rest] = process.argv.slice(2);
  try {
    if (command === 'plan') commandPlan(rest);
    else if (command === 'run') commandRun(rest);
    else if (command === 'dry-run') commandDryRun(rest);
    else if (command === 'merge') commandMerge(rest);
    else if (command === 'verify') commandVerify(rest);
    else {
      throw new CliError(
        'Usage: node scripts/ci/mutation-sharding.mjs <plan|run|dry-run|merge|verify> [options]'
      );
    }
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
