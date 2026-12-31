#!/usr/bin/env node
/**
 * Mutation × coverage cross-analysis (change `ci-coverage-enforcement-improvements`).
 *
 * Stryker runs with `coverageAnalysis: 'off'`, so its report cannot tell a
 * mutant that survived because tests never execute that code (`NoCoverage`)
 * from one that survived because tests execute it but do not assert the
 * behaviour (`Survived` on covered code). This script joins the mutation
 * report with `coverage-summary.json` and classifies every mutant per file:
 *
 *   - `uncovered`: `NoCoverage` mutants, or `Survived` mutants in a file with
 *     no covered statements/lines
 *   - `coveredButSurviving`: `Survived` mutants in a file that coverage says
 *     is exercised
 *   - `killed`: `Killed` / `Timeout` mutants
 *
 * Enforced entries in `.coverage-critical-paths.json` fail the gate if they
 * have any `coveredButSurviving` mutant. Exempt entries are reported but not
 * gated (that is what the exemption means).
 *
 * Usage:
 *   node scripts/ci/mutation-coverage-cross.mjs [--mutation <path>]
 *     [--coverage <path>] [--critical-paths <path>] [--workspace-root <dir>]
 *     [--workspace server|client] [--json-out <path>] [--summary <path>]
 *     [--github-summary]
 *
 * Exit codes:
 *   0  analysis complete and gate passed
 *   1  gate failed or an input report is missing/corrupt
 *   2  usage error
 */
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
export const DEFAULT_MUTATION_REPORT = 'reports/mutation/mutation.json';
export const DEFAULT_MUTATION_SHARDS_DIR = 'reports/mutation/shards';
export const DEFAULT_COVERAGE_REPORT =
  'apps/server/tests/coverage/coverage-summary.json';
export const DEFAULT_CRITICAL_PATHS = '.coverage-critical-paths.json';
export const DEFAULT_WORKSPACE_ROOT = 'apps/server';
const DETECTED = new Set(['Killed', 'Timeout']);
const SIMPLE_METRICS = ['statements', 'lines'];

class CliError extends Error {
  constructor(message, exitCode = 2) {
    super(message);
    this.exitCode = exitCode;
  }
}

function normalizePath(value) {
  return String(value).replaceAll('\\', '/').replace(/^\.\//, '');
}

function isAbsolutePath(value) {
  return (
    isAbsolute(value) ||
    /^[A-Za-z]:[\\/]/.test(value) ||
    String(value).startsWith('\\\\')
  );
}

/** Normalize a mutation/coverage path to workspace-relative POSIX form. */
export function toWorkspaceRelative(
  filePath,
  { root = ROOT, workspaceRoot } = {}
) {
  const raw = String(filePath);
  if (isAbsolutePath(raw)) {
    const absolute = isAbsolute(raw) ? raw : resolve(root, raw);
    return normalizePath(relative(workspaceRoot, absolute));
  }
  let normalized = normalizePath(raw);
  const workspaceId = workspaceRoot
    ? workspaceRoot.replaceAll('\\', '/').split('/').filter(Boolean).at(-1)
    : null;
  const prefixes = [
    workspaceId ? `apps/${workspaceId}/` : null,
    workspaceRoot
      ? `${normalizePath(relative(root, workspaceRoot)).replace(/\/$/, '')}/`
      : null,
  ].filter(Boolean);
  for (const prefix of prefixes) {
    if (normalized.startsWith(prefix)) {
      normalized = normalized.slice(prefix.length);
      break;
    }
    const index = normalized.indexOf(`/${prefix}`);
    if (index >= 0) {
      normalized = normalized.slice(index + 1 + prefix.length);
      break;
    }
  }
  return normalized;
}

function listMutationFiles(mutationPath) {
  if (!existsSync(mutationPath)) {
    throw new Error(`mutation report path does not exist: ${mutationPath}`);
  }
  let entries;
  try {
    entries = readdirSync(mutationPath, { withFileTypes: true });
  } catch {
    // A file is a valid report path.
    return [mutationPath];
  }
  void entries;
  const found = [];
  const walk = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const absolute = join(directory, entry.name);
      if (entry.isDirectory()) walk(absolute);
      else if (entry.name === 'mutation.json') found.push(absolute);
    }
  };
  walk(mutationPath);
  return found.sort();
}

/** Load and merge the merged report or all per-shard reports. */
export function loadMutationReport(mutationPath) {
  const files = listMutationFiles(resolve(mutationPath));
  if (!files.length) {
    throw new Error(`no mutation.json found under ${mutationPath}`);
  }
  const merged = { files: {} };
  for (const filePath of files) {
    let report;
    try {
      report = JSON.parse(readFileSync(filePath, 'utf8'));
    } catch (error) {
      throw new Error(`invalid mutation report ${filePath}: ${error.message}`);
    }
    if (!report || typeof report !== 'object' || !report.files) {
      throw new Error(`mutation report ${filePath} has no files object`);
    }
    for (const [file, entry] of Object.entries(report.files)) {
      if (!merged.files[file]) merged.files[file] = { mutants: [] };
      merged.files[file].mutants.push(...(entry?.mutants ?? []));
    }
  }
  return merged;
}

/** Load coverage-summary.json into a workspace-relative map. */
export function loadCoverageSummary(
  coveragePath,
  { root = ROOT, workspaceRoot } = {}
) {
  const absolute = resolve(coveragePath);
  if (!existsSync(absolute)) {
    throw new Error(`coverage summary does not exist: ${coveragePath}`);
  }
  let summary;
  try {
    summary = JSON.parse(readFileSync(absolute, 'utf8'));
  } catch (error) {
    throw new Error(
      `invalid coverage summary ${coveragePath}: ${error.message}`
    );
  }
  const coverage = new Map();
  for (const [key, entry] of Object.entries(summary ?? {})) {
    if (key === 'total' || !entry) continue;
    const rel = toWorkspaceRelative(key, { root, workspaceRoot });
    const covered =
      SIMPLE_METRICS.some((metric) => (entry?.[metric]?.covered ?? 0) > 0) &&
      SIMPLE_METRICS.some((metric) => (entry?.[metric]?.total ?? 0) > 0);
    coverage.set(rel, { covered, entry });
  }
  return coverage;
}

/** Classify mutants into uncovered / covered-but-surviving / killed per file. */
export function analyzeMutationCoverage({
  report,
  coverage,
  root = ROOT,
  workspaceRoot,
}) {
  const files = new Map();
  for (const [rawFile, entry] of Object.entries(report?.files ?? {})) {
    const file = toWorkspaceRelative(rawFile, { root, workspaceRoot });
    const covered = coverage?.get(file)?.covered ?? false;
    const record = {
      file,
      uncovered: 0,
      coveredButSurviving: 0,
      killed: 0,
      ignored: 0,
      survivors: [],
    };
    for (const mutant of entry?.mutants ?? []) {
      const status = mutant.status;
      if (status === 'NoCoverage') {
        record.uncovered++;
      } else if (status === 'Survived') {
        if (covered) {
          record.coveredButSurviving++;
          record.survivors.push({
            file,
            line:
              mutant.location?.start?.line ??
              mutant.location?.start?.column ??
              null,
            mutatorName: mutant.mutatorName ?? mutant.mutator ?? null,
            replacement: mutant.replacement ?? null,
            status,
          });
        } else {
          record.uncovered++;
        }
      } else if (DETECTED.has(status)) {
        record.killed++;
      } else {
        record.ignored++;
      }
    }
    if (
      record.uncovered +
        record.coveredButSurviving +
        record.killed +
        record.ignored >
      0
    ) {
      files.set(file, record);
    }
  }
  const list = [...files.values()].sort((a, b) => a.file.localeCompare(b.file));
  const totals = {
    files: list.length,
    uncovered: list.reduce((sum, item) => sum + item.uncovered, 0),
    coveredButSurviving: list.reduce(
      (sum, item) => sum + item.coveredButSurviving,
      0
    ),
    killed: list.reduce((sum, item) => sum + item.killed, 0),
    ignored: list.reduce((sum, item) => sum + item.ignored, 0),
  };
  return { files: list, totals };
}

/** Gate: enforced critical paths must have no covered-but-surviving mutant. */
export function evaluateCriticalGate({
  analysis,
  criticalPaths,
  workspace = 'server',
}) {
  const enforced = (criticalPaths?.paths ?? []).filter(
    (entry) => entry.workspace === workspace && entry.status === 'enforced'
  );
  const violations = [];
  for (const entry of enforced) {
    const normalized = normalizePath(entry.path);
    const file = analysis.files.find(
      (candidate) => candidate.file === normalized
    );
    if (file && file.coveredButSurviving > 0) {
      violations.push({
        file: normalized,
        count: file.coveredButSurviving,
        survivors: file.survivors,
      });
    }
  }
  return {
    passed: violations.length === 0,
    enforcedChecked: enforced.length,
    violations,
  };
}

export function renderMarkdown(analysis, gate) {
  const lines = [
    '## Mutation × coverage cross-analysis',
    '',
    `Files analysed: **${analysis.totals.files}** — uncovered: **${analysis.totals.uncovered}**, covered-but-surviving: **${analysis.totals.coveredButSurviving}**, killed: **${analysis.totals.killed}**, ignored: **${analysis.totals.ignored}**`,
    '',
    '| File | Uncovered | Covered-but-surviving | Killed |',
    '| --- | ---: | ---: | ---: |',
  ];
  for (const file of analysis.files) {
    lines.push(
      `| \`${file.file}\` | ${file.uncovered} | ${file.coveredButSurviving} | ${file.killed} |`
    );
  }
  if (analysis.totals.files === 0) {
    lines.push('| _(no mutants in report)_ | 0 | 0 | 0 |');
  }
  lines.push('');
  if (gate.enforcedChecked === 0) {
    lines.push('Gate: **PASS** (no enforced critical paths).');
  } else if (gate.passed) {
    lines.push(
      `Gate: **PASS** (${gate.enforcedChecked} enforced critical path(s), no covered-but-surviving mutants).`
    );
  } else {
    lines.push(
      `Gate: **FAIL** — ${gate.violations.length} enforced critical path(s) have covered-but-surviving mutants:`
    );
    for (const violation of gate.violations) {
      lines.push(
        `- \`${violation.file}\`: ${violation.count} covered-but-surviving mutant(s)`
      );
      for (const survivor of violation.survivors) {
        lines.push(
          `  - line ${survivor.line ?? '?'}: ${survivor.mutatorName ?? 'unknown'} → \`${String(survivor.replacement ?? '').slice(0, 80)}\``
        );
      }
    }
  }
  return `${lines.join('\n')}\n`;
}

function parseArgs(argv) {
  const options = {
    mutation: null,
    coverage: join(ROOT, DEFAULT_COVERAGE_REPORT),
    criticalPaths: join(ROOT, DEFAULT_CRITICAL_PATHS),
    workspaceRoot: join(ROOT, DEFAULT_WORKSPACE_ROOT),
    workspace: 'server',
    jsonOut: null,
    summary: null,
    githubSummary: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--github-summary') options.githubSummary = true;
    else if (arg === '--mutation') options.mutation = resolve(argv[++i]);
    else if (arg === '--coverage') options.coverage = resolve(argv[++i]);
    else if (arg === '--critical-paths')
      options.criticalPaths = resolve(argv[++i]);
    else if (arg === '--workspace-root')
      options.workspaceRoot = resolve(argv[++i]);
    else if (arg === '--workspace') options.workspace = argv[++i];
    else if (arg === '--json-out') options.jsonOut = resolve(argv[++i]);
    else if (arg === '--summary') options.summary = resolve(argv[++i]);
    else {
      throw new CliError(`Unknown option: ${arg}`);
    }
  }
  if (!['server', 'client'].includes(options.workspace)) {
    throw new CliError('--workspace must be server or client');
  }
  if (!options.mutation) {
    const merged = join(ROOT, DEFAULT_MUTATION_REPORT);
    const shards = join(ROOT, DEFAULT_MUTATION_SHARDS_DIR);
    options.mutation = existsSync(merged)
      ? merged
      : existsSync(shards)
        ? shards
        : merged;
  }
  return options;
}

function writeOut(filePath, content) {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, content);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  let report;
  try {
    report = loadMutationReport(options.mutation);
  } catch (error) {
    console.error(`❌ ${error.message}`);
    process.exit(1);
  }
  let coverage;
  try {
    coverage = loadCoverageSummary(options.coverage, {
      root: ROOT,
      workspaceRoot: options.workspaceRoot,
    });
  } catch (error) {
    console.error(`❌ ${error.message}`);
    process.exit(1);
  }
  let criticalPaths = { paths: [] };
  try {
    criticalPaths = JSON.parse(readFileSync(options.criticalPaths, 'utf8'));
  } catch (error) {
    console.error(
      `❌ cannot read critical-path policy ${options.criticalPaths}: ${error.message}`
    );
    process.exit(1);
  }
  const analysis = analyzeMutationCoverage({
    report,
    coverage,
    root: ROOT,
    workspaceRoot: options.workspaceRoot,
  });
  const gate = evaluateCriticalGate({
    analysis,
    criticalPaths,
    workspace: options.workspace,
  });
  const markdown = renderMarkdown(analysis, gate);
  console.log(markdown);
  if (options.jsonOut) {
    writeOut(
      options.jsonOut,
      `${JSON.stringify({ generatedAt: new Date().toISOString(), ...analysis, gate }, null, 2)}\n`
    );
  }
  if (options.summary) writeOut(options.summary, markdown);
  if (options.githubSummary && process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
  }
  process.exit(gate.passed ? 0 : 1);
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    await main();
  } catch (error) {
    if (error instanceof CliError) {
      console.error(error.message);
      process.exit(error.exitCode);
    }
    console.error(`❌ ${error.message}`);
    process.exit(1);
  }
}
