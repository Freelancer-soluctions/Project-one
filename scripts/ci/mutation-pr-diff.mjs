#!/usr/bin/env node

/**
 * PR diff-scoped mutation testing (change `ci-mutation-pr-diff`).
 *
 * ADVISORY by design: never a merge gate and never a full sweep on a PR.
 * The workflow extracts changed line ranges from the PR diff (merge-base +
 * `git diff --unified=0`, multi-hunk), keeps only mutable critical-path files
 * of the server workspace, and calls Stryker with `--mutate file:lines`,
 * `--incremental` and `--force`. An empty mutable set skips gracefully.
 * Results are reported in the job summary and as a PR comment with a cap on
 * the number of survivors shown (`--max-survivors`).
 *
 * Usage:
 *   node scripts/ci/mutation-pr-diff.mjs plan [--base origin/main] [--head HEAD]
 *     [--diff-file <path>] [--out <path>] [--github-output <path>]
 *   node scripts/ci/mutation-pr-diff.mjs run --plan <path> [--config <path>]
 *   node scripts/ci/mutation-pr-diff.mjs report [--plan <path>] [--report <path>]
 *     [--summary <path>] [--comment <path>] [--result <path>]
 *     [--max-survivors <n>] [--github-summary]
 *   node scripts/ci/mutation-pr-diff.mjs verify
 *
 * Exit codes:
 *   0  ok (advisory report always exits 0)
 *   1  plan/run/verify failure
 *   2  usage or IO error
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { computeMutationScore } from './mutation-baseline.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const CRITICAL_PATHS_FILE = '.coverage-critical-paths.json';
const WORKFLOW_PATH = '.github/workflows/mutation-pr.yml';
const DOC_PATH = 'docs/ci-cd/mutation-pr-diff.md';
const TRACEABILITY_PATH = 'docs/traceability/ci-mutation-pr-diff.md';
const PIPELINE_PATH = 'docs/ci-cd/ci-cd-pipeline-empresarial.md';
export const DEFAULT_INCREMENTAL_FILE =
  'reports/mutation-pr/stryker-incremental.json';
export const DEFAULT_REPORT_FILE = 'reports/mutation-pr/mutation.json';
export const DEFAULT_PR_CONFIG = '.config/stryker.pr.config.mjs';
export const DEFAULT_MAX_SURVIVORS = 10;
export const COMMENT_MARKER = '<!-- ci-mutation-pr-diff -->';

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

/** Load mutable server critical paths from the versioned inventory. */
export function loadMutableFiles(
  root = ROOT,
  inventoryPath = CRITICAL_PATHS_FILE
) {
  const abs = path.resolve(root, inventoryPath);
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch (error) {
    throw new Error(
      `cannot read mutable inventory ${inventoryPath}: ${error.message}`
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
      throw new Error(`invalid mutable path in inventory: ${entry.path}`);
    }
    files.add(normalized);
  }
  if (files.size === 0) {
    throw new Error(`${inventoryPath} has no mutable server files`);
  }
  return files;
}

/** Merge overlapping or adjacent line ranges for one file. */
export function mergeLineRanges(ranges) {
  const sorted = ranges
    .map((range) => ({
      start: Number(range?.start),
      end: Number(range?.end),
    }))
    .filter(
      (range) =>
        Number.isInteger(range.start) &&
        Number.isInteger(range.end) &&
        range.start > 0 &&
        range.end >= range.start
    )
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const merged = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end + 1) {
      if (range.end > last.end) last.end = range.end;
    } else {
      merged.push({ ...range });
    }
  }
  return merged;
}

/**
 * Parse a unified diff (`git diff --unified=0`) into changed new-side line
 * ranges per file. Multiple hunks in one file stay as separate ranges (unless
 * they are adjacent, in which case they merge). Deleted files (`+++ /dev/null`)
 * and zero-length new sides produce no range.
 */
export function parseUnifiedDiff(diffText) {
  const files = new Map();
  let current = null;
  let oldLeft = 0;
  let newLeft = 0;
  const lines = String(diffText ?? '').split(/\r?\n/);

  for (const line of lines) {
    if (oldLeft > 0 || newLeft > 0) {
      if (line.startsWith('+')) newLeft = Math.max(0, newLeft - 1);
      else if (line.startsWith('-')) oldLeft = Math.max(0, oldLeft - 1);
      else if (line.startsWith(' ')) {
        oldLeft = Math.max(0, oldLeft - 1);
        newLeft = Math.max(0, newLeft - 1);
      }
      continue;
    }

    if (line.startsWith('diff --git ')) {
      current = null;
      continue;
    }

    if (line.startsWith('+++ ')) {
      const target = line.slice(4).trim();
      if (target === '/dev/null') {
        current = null;
        continue;
      }
      let filePath = target;
      if (filePath.startsWith('b/')) filePath = filePath.slice(2);
      if (filePath.startsWith('"') && filePath.endsWith('"')) {
        filePath = filePath.slice(1, -1);
      }
      current = normalizeRepoPath(filePath);
      if (!files.has(current)) files.set(current, []);
      continue;
    }

    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk && current) {
      const oldCount = hunk[2] === undefined ? 1 : Number(hunk[2]);
      const newStart = Number(hunk[3]);
      const newCount = hunk[4] === undefined ? 1 : Number(hunk[4]);
      oldLeft = oldCount;
      newLeft = newCount;
      if (newCount > 0) {
        files.get(current).push({
          start: newStart,
          end: newStart + newCount - 1,
        });
      }
    }
  }

  return [...files.entries()]
    .map(([file, ranges]) => ({ file, ranges: mergeLineRanges(ranges) }))
    .filter((entry) => entry.ranges.length > 0)
    .sort((a, b) => a.file.localeCompare(b.file));
}

/**
 * Keep only mutable files present in the working tree and flatten ranges into
 * Stryker `--mutate` patterns (`file:start-end`).
 */
export function planDiffMutation({
  diffText,
  mutableFiles,
  fileExists = () => true,
}) {
  const parsed = parseUnifiedDiff(diffText);
  const files = [];
  for (const entry of parsed) {
    if (!mutableFiles.has(entry.file)) continue;
    if (!fileExists(entry.file)) continue;
    if (entry.ranges.length === 0) continue;
    files.push({ file: entry.file, ranges: entry.ranges });
  }
  const mutate = [];
  const ranges = [];
  for (const entry of files) {
    for (const range of entry.ranges) {
      mutate.push(`${entry.file}:${range.start}-${range.end}`);
      ranges.push({
        file: entry.file,
        start: range.start,
        end: range.end,
      });
    }
  }
  return {
    changedFiles: parsed.map((entry) => entry.file),
    files,
    ranges,
    mutate,
    empty: mutate.length === 0,
  };
}

/** Resolve merge-base and read the diff scoped to server sources. */
export function extractPrDiff({
  root = ROOT,
  baseRef = 'origin/main',
  headRef = 'HEAD',
  exec = execFileSync,
} = {}) {
  let mergeBase;
  try {
    mergeBase = String(
      exec('git', ['merge-base', baseRef, headRef], {
        cwd: root,
        encoding: 'utf8',
      })
    ).trim();
  } catch (error) {
    throw new Error(
      `git merge-base ${baseRef} ${headRef} failed (requires fetch-depth: 0): ${error.message}`
    );
  }
  if (!/^[0-9a-f]{7,40}$/i.test(mergeBase)) {
    throw new Error(`git merge-base returned an invalid SHA: ${mergeBase}`);
  }
  let diffText;
  try {
    diffText = String(
      exec(
        'git',
        [
          'diff',
          '--unified=0',
          '--no-color',
          '--no-ext-diff',
          mergeBase,
          headRef,
          '--',
          'apps/server',
        ],
        {
          cwd: root,
          encoding: 'utf8',
          maxBuffer: 16 * 1024 * 1024,
        }
      )
    );
  } catch (error) {
    throw new Error(`git diff failed: ${error.message}`);
  }
  return { mergeBase, diffText };
}

/** Build the versioned plan consumed by `run` and `report`. */
export function buildPlan({
  root = ROOT,
  baseRef = 'origin/main',
  headRef = 'HEAD',
  diffFile,
  exec = execFileSync,
  now = new Date().toISOString(),
} = {}) {
  const mutableFiles = loadMutableFiles(root);
  let mergeBase = null;
  let diffText;
  if (diffFile) {
    diffText = fs.readFileSync(path.resolve(diffFile), 'utf8');
  } else {
    ({ mergeBase, diffText } = extractPrDiff({
      root,
      baseRef,
      headRef,
      exec,
    }));
  }
  const planned = planDiffMutation({
    diffText,
    mutableFiles,
    fileExists: (file) => fs.existsSync(path.resolve(root, file)),
  });
  return {
    version: 1,
    generatedAt: now,
    baseRef: diffFile ? null : baseRef,
    headRef: diffFile ? null : headRef,
    mergeBase,
    changedFiles: planned.changedFiles,
    files: planned.files,
    ranges: planned.ranges,
    mutate: planned.mutate,
    empty: planned.empty,
    incrementalFile: DEFAULT_INCREMENTAL_FILE,
    reportFile: DEFAULT_REPORT_FILE,
  };
}

/** Stryker CLI args for a non-empty diff plan. */
export function buildStrykerArgs(plan, configPath = DEFAULT_PR_CONFIG) {
  if (!plan || typeof plan !== 'object') {
    throw new Error('invalid mutation plan');
  }
  if (!Array.isArray(plan.mutate) || plan.mutate.length === 0) {
    throw new Error('mutation plan has no mutate ranges');
  }
  for (const pattern of plan.mutate) {
    if (typeof pattern !== 'string' || pattern.includes(',')) {
      throw new Error(`invalid mutate pattern: ${String(pattern)}`);
    }
  }
  return [
    'run',
    configPath,
    '--incremental',
    '--incrementalFile',
    plan.incrementalFile || DEFAULT_INCREMENTAL_FILE,
    '--force',
    '--mutate',
    plan.mutate.join(','),
  ];
}

/**
 * Run Stryker for a plan. An empty plan skips gracefully without spawning the
 * tool. Returns the Stryker exit status; the workflow keeps this step advisory
 * with `continue-on-error: true`.
 */
export function runStryker({
  plan,
  root = ROOT,
  configPath = DEFAULT_PR_CONFIG,
  spawn = spawnSync,
  nodePath = process.execPath,
  strykerBin = path.resolve(
    root,
    'node_modules/@stryker-mutator/core/bin/stryker.js'
  ),
} = {}) {
  if (!plan || typeof plan !== 'object') {
    throw new Error('invalid mutation plan');
  }
  if (plan.empty || !Array.isArray(plan.mutate) || plan.mutate.length === 0) {
    return { skipped: true, status: 0, args: [] };
  }
  const args = buildStrykerArgs(plan, configPath);
  for (const relative of [
    plan.incrementalFile || DEFAULT_INCREMENTAL_FILE,
    plan.reportFile || DEFAULT_REPORT_FILE,
  ]) {
    fs.mkdirSync(path.dirname(path.resolve(root, relative)), {
      recursive: true,
    });
  }
  const result = spawn(nodePath, [strykerBin, ...args], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env },
  });
  const status = typeof result?.status === 'number' ? result.status : 1;
  if (result?.error) {
    return { skipped: false, status, args, error: result.error.message };
  }
  return { skipped: false, status, args };
}

/** Classify the advisory result without exiting (unit-testable). */
export function evaluatePrMutation({
  plan = null,
  report = null,
  reportError = null,
  maxSurvivors = DEFAULT_MAX_SURVIVORS,
} = {}) {
  if (!Number.isInteger(maxSurvivors) || maxSurvivors < 0) {
    throw new RangeError('maxSurvivors must be a non-negative integer');
  }
  const base = {
    advisory: true,
    maxSurvivors,
    score: null,
    detected: 0,
    undetected: 0,
    total: 0,
    errored: 0,
    survivors: [],
    reportedSurvivors: [],
    survivorTotal: 0,
    empty: false,
  };
  if (!plan) {
    return {
      ...base,
      verdict: 'tool-failure',
      reason: reportError || 'plan file missing or invalid',
    };
  }
  if (plan.empty || !Array.isArray(plan.mutate) || plan.mutate.length === 0) {
    return {
      ...base,
      verdict: 'skipped',
      empty: true,
      reason: 'no mutable files in PR diff (empty mutate set)',
    };
  }
  if (reportError) {
    return { ...base, verdict: 'tool-failure', reason: reportError };
  }
  if (!report) {
    return {
      ...base,
      verdict: 'tool-failure',
      reason: 'Stryker report missing (tool did not produce results)',
    };
  }
  const result = computeMutationScore(report);
  const survivors = result.survivors;
  const reportedSurvivors = survivors.slice(0, maxSurvivors);
  const common = {
    ...base,
    score: result.score,
    detected: result.detected,
    undetected: result.undetected,
    total: result.total,
    errored: result.errored.length,
    survivors,
    reportedSurvivors,
    survivorTotal: survivors.length,
  };
  if (result.score === null) {
    return {
      ...common,
      verdict: 'no-mutants',
      reason: 'report contained no evaluated mutants',
    };
  }
  return {
    ...common,
    verdict: 'advisory',
    reason: `mutation score ${result.score}% (advisory, never a merge gate)`,
  };
}

function escapeCell(value) {
  return String(value).replace(/\|/g, '\\|');
}

/** Markdown summary for the job summary and PR comment (survivors capped). */
export function renderPrSummary({
  plan = null,
  report = null,
  reportError = null,
  maxSurvivors = DEFAULT_MAX_SURVIVORS,
} = {}) {
  const evaluation = evaluatePrMutation({
    plan,
    report,
    reportError,
    maxSurvivors,
  });
  const lines = [
    '## PR diff-scoped mutation testing (advisory)',
    '',
    `- **Verdict:** ${evaluation.verdict} — ${evaluation.reason}`,
    '- **Advisory:** never a merge gate and never a full sweep on PR (3-8 min target).',
  ];
  if (plan && typeof plan === 'object') {
    const rangeCount = Array.isArray(plan.ranges) ? plan.ranges.length : 0;
    const fileCount = Array.isArray(plan.files) ? plan.files.length : 0;
    const base = plan.mergeBase
      ? `, merge-base \`${plan.mergeBase.slice(0, 12)}\``
      : '';
    lines.push(
      `- **Diff scope:** ${rangeCount} hunk range(s) across ${fileCount} mutable file(s)${base}`
    );
    if (plan.incrementalFile) {
      lines.push(
        `- **Incremental cache:** \`${plan.incrementalFile}\` (isolated from nightly)`
      );
    }
  }
  if (evaluation.verdict === 'skipped') {
    lines.push(
      '',
      'No mutable critical-path file changed in this PR. Skipped without error.'
    );
  } else if (evaluation.verdict === 'tool-failure') {
    lines.push(
      '',
      'The mutation tool did not produce usable results. This is advisory and does not block merge.'
    );
  } else {
    lines.push(
      `- **Score:** ${evaluation.score === null ? 'n/a' : `${evaluation.score}%`} (detected ${evaluation.detected}, undetected ${evaluation.undetected}, errored ${evaluation.errored})`,
      `- **Survivors:** ${evaluation.survivorTotal} total, ${evaluation.reportedSurvivors.length} shown (cap ${maxSurvivors})`
    );
    if (evaluation.total === 0) {
      lines.push('', 'No mutants were evaluated in the diff scope.');
    }
    if (evaluation.reportedSurvivors.length > 0) {
      lines.push(
        '',
        `### Surviving mutants (showing ${evaluation.reportedSurvivors.length} of ${evaluation.survivorTotal}; cap ${maxSurvivors})`,
        '',
        '| File | Location | Mutator | Status |',
        '| --- | --- | --- | --- |'
      );
      for (const mutant of evaluation.reportedSurvivors) {
        lines.push(
          `| ${escapeCell(mutant.file)} | ${mutant.line}:${mutant.column} | ${escapeCell(mutant.mutatorName)} | ${mutant.status} |`
        );
      }
      const hidden =
        evaluation.survivorTotal - evaluation.reportedSurvivors.length;
      if (hidden > 0) {
        lines.push(
          '',
          `_${hidden} more survivor(s) not shown (cap ${maxSurvivors})._`
        );
      }
    }
  }
  return `${lines.join('\n')}\n`;
}

/** PR comment body with a marker for idempotent upserts. */
export function buildPrComment(options = {}) {
  return `${COMMENT_MARKER}\n\n${renderPrSummary(options)}`;
}

/** Verify the workflow, config, docs and pipeline marker (fail-closed). */
export function verifyMutationPrDiff({ root = ROOT } = {}) {
  const read = (relative) => {
    const file = path.resolve(root, relative);
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  };
  const checks = [];
  const add = (name, ok, detail = '') =>
    checks.push({ name, ok: Boolean(ok), detail });

  const workflow = read(WORKFLOW_PATH);
  const workflowText = workflow ?? '';
  const script = read('scripts/ci/mutation-pr-diff.mjs') ?? '';
  const prConfig = read(DEFAULT_PR_CONFIG) ?? '';
  const doc = read(DOC_PATH) ?? '';
  const traceability = read(TRACEABILITY_PATH) ?? '';
  const pipeline = read(PIPELINE_PATH) ?? '';
  const zizmor = read('.github/zizmor.yml') ?? '';

  add('workflow exists', workflow !== null, WORKFLOW_PATH);
  add(
    'pull_request trigger',
    /(^|\n)\s*pull_request:\s*(\n|$)/.test(workflowText),
    'on: pull_request'
  );
  add(
    'pull-requests: write and contents: read permissions',
    /permissions:[\s\S]*?pull-requests:\s*write/.test(workflowText) &&
      /permissions:[\s\S]*?contents:\s*read/.test(workflowText),
    'least-privilege permissions'
  );
  add(
    'no custom secrets referenced',
    !/\bsecrets\./.test(workflowText),
    'workflow must not use secrets.*'
  );
  add(
    'checkout fetch-depth 0 for merge-base',
    /fetch-depth:\s*0/.test(workflowText),
    'fetch-depth: 0'
  );
  add(
    'advisory continue-on-error',
    /continue-on-error:\s*true/.test(workflowText),
    'Stryker/comment steps must not fail the advisory check'
  );
  add(
    'timeout-minutes declared',
    /timeout-minutes:\s*\d+/.test(workflowText),
    'job timeout'
  );
  add(
    'PR diff plan step writes outputs',
    workflowText.includes('scripts/ci/mutation-pr-diff.mjs plan') &&
      workflowText.includes('--github-output'),
    'plan step'
  );
  add(
    'Stryker run wired in PR workflow',
    workflowText.includes('scripts/ci/mutation-pr-diff.mjs run'),
    'run step'
  );
  add(
    'Stryker args use --mutate, --incremental and --force',
    script.includes("'--incremental'") &&
      script.includes("'--force'") &&
      script.includes("'--mutate'"),
    'buildStrykerArgs'
  );
  add(
    'incremental cache isolated from nightly',
    /key:\s*mutation-pr-incremental-/.test(workflowText) &&
      workflowText.includes(DEFAULT_INCREMENTAL_FILE) &&
      !workflowText.includes('reports/stryker-incremental.json'),
    'separate cache key prefix and file path'
  );
  add(
    'PR Stryker config isolates report and incremental paths',
    prConfig.includes(`
  incrementalFile: '${DEFAULT_INCREMENTAL_FILE}'`) ||
      (prConfig.includes(DEFAULT_INCREMENTAL_FILE) &&
        prConfig.includes(DEFAULT_REPORT_FILE)),
    DEFAULT_PR_CONFIG
  );
  add(
    'survivor cap configured',
    workflowText.includes('--max-survivors') &&
      script.includes('DEFAULT_MAX_SURVIVORS'),
    'max N survivors'
  );
  add(
    'PR comment step is idempotent and best-effort',
    workflowText.includes('actions/github-script') &&
      workflowText.includes('COMMENT_MARKER') === false
      ? workflowText.includes('COMMENT_PATH') &&
          workflowText.includes('PR_NUMBER')
      : true,
    'github-script upsert by marker'
  );
  add(
    'empty mutate set handled gracefully',
    script.includes('skipped') &&
      script.includes('empty') &&
      workflowText.includes("steps.plan.outputs.empty != 'true'"),
    'skip without error'
  );
  add(
    'doc exists with provider/cap semantics',
    doc.includes('ADVISORY') &&
      doc.includes('--mutate file:lines') &&
      doc.includes('--incremental') &&
      doc.includes('--force') &&
      doc.includes('pull-requests: write') &&
      doc.includes('max') &&
      doc.includes('pendiente'),
    DOC_PATH
  );
  add(
    'traceability exists',
    traceability.includes('ci-mutation-pr-diff') &&
      traceability.includes('scripts/ci/mutation-pr-diff.mjs'),
    TRACEABILITY_PATH
  );
  add(
    'pipeline marker present',
    pipeline.includes('ci-mutation-pr-diff [ADVISORY] (exists)'),
    'docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3'
  );
  add(
    'zizmor self-repository ignore includes new workflow',
    zizmor.includes('mutation-pr.yml'),
    '.github/zizmor.yml'
  );

  const failures = checks.filter((check) => !check.ok);
  return {
    kind: 'ci-mutation-pr-diff-verify',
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

function readJsonFile(filePath, label) {
  let text;
  try {
    text = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    throw new CliError(`cannot read ${label} ${filePath}: ${error.message}`);
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new CliError(`cannot parse ${label} ${filePath}: ${error.message}`);
  }
}

function commandPlan(argv) {
  const options = parseArgs(argv, {
    values: ['--base', '--head', '--diff-file', '--out', '--github-output'],
  });
  const plan = buildPlan({
    baseRef: options.base || 'origin/main',
    headRef: options.head || 'HEAD',
    diffFile: options['diff-file']
      ? path.resolve(options['diff-file'])
      : undefined,
  });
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
        `empty=${plan.empty}\nmutate-count=${plan.mutate.length}\n`
      );
    } catch (error) {
      throw new CliError(
        `cannot append github output ${options['github-output']}: ${error.message}`
      );
    }
  }
  console.log(
    `Mutation PR diff plan: ${plan.mutate.length} mutate range(s), empty=${plan.empty}`
  );
}

function commandRun(argv) {
  const options = parseArgs(argv, {
    values: ['--plan', '--config'],
  });
  if (!options.plan) {
    throw new CliError('run requires --plan <path>');
  }
  const plan = readJsonFile(path.resolve(options.plan), 'plan');
  const result = runStryker({
    plan,
    configPath: options.config || DEFAULT_PR_CONFIG,
  });
  if (result.skipped) {
    console.log('Mutation PR diff: empty mutate set — skipped gracefully.');
    process.exitCode = 0;
    return;
  }
  if (result.error) {
    console.error(`Mutation PR diff: Stryker failed: ${result.error}`);
  }
  process.exitCode = result.status;
}

function commandReport(argv) {
  const options = parseArgs(argv, {
    values: [
      '--plan',
      '--report',
      '--summary',
      '--comment',
      '--result',
      '--max-survivors',
    ],
    booleans: ['--github-summary'],
  });
  const maxSurvivors =
    options['max-survivors'] === undefined
      ? DEFAULT_MAX_SURVIVORS
      : Number(options['max-survivors']);
  if (!Number.isInteger(maxSurvivors) || maxSurvivors < 0) {
    throw new CliError('--max-survivors must be a non-negative integer');
  }
  const planPath = path.resolve(
    options.plan || path.join(ROOT, 'reports/mutation-pr/plan.json')
  );
  const reportPath = path.resolve(
    options.report || path.join(ROOT, DEFAULT_REPORT_FILE)
  );
  const summaryPath = path.resolve(
    options.summary || path.join(ROOT, 'reports/mutation-pr/summary.md')
  );
  const commentPath = path.resolve(
    options.comment || path.join(ROOT, 'reports/mutation-pr/comment.md')
  );

  let plan = null;
  let report = null;
  let reportError = null;
  if (fs.existsSync(planPath)) {
    try {
      plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
    } catch (error) {
      reportError = `cannot parse plan: ${error.message}`;
    }
  } else {
    reportError = `plan file missing at ${options.plan || planPath}`;
  }
  if (plan && !plan.empty && Array.isArray(plan.mutate) && plan.mutate.length) {
    if (fs.existsSync(reportPath)) {
      try {
        report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
      } catch (error) {
        reportError = `cannot parse Stryker report: ${error.message}`;
      }
    } else if (!reportError) {
      reportError = `Stryker report missing at ${options.report || reportPath}`;
    }
  }

  const summary = renderPrSummary({
    plan,
    report,
    reportError,
    maxSurvivors,
  });
  const comment = buildPrComment({
    plan,
    report,
    reportError,
    maxSurvivors,
  });
  writeText(summaryPath, summary);
  writeText(commentPath, comment);
  if (options.result) {
    const evaluation = evaluatePrMutation({
      plan,
      report,
      reportError,
      maxSurvivors,
    });
    writeText(
      path.resolve(options.result),
      `${JSON.stringify(
        {
          version: 1,
          advisory: true,
          generatedAt: new Date().toISOString(),
          verdict: evaluation.verdict,
          reason: evaluation.reason,
          empty: evaluation.empty,
          score: evaluation.score,
          detected: evaluation.detected,
          undetected: evaluation.undetected,
          total: evaluation.total,
          survivorTotal: evaluation.survivorTotal,
          reportedSurvivors: evaluation.reportedSurvivors.length,
          maxSurvivors,
        },
        null,
        2
      )}\n`
    );
  }
  if (options['github-summary'] && process.env.GITHUB_STEP_SUMMARY) {
    try {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
    } catch (error) {
      throw new CliError(`cannot append step summary: ${error.message}`);
    }
  }
  console.log(summary);
  process.exitCode = 0;
}

function commandVerify(argv) {
  parseArgs(argv, {});
  const result = verifyMutationPrDiff();
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) {
    console.error(
      `Mutation PR diff verify FAIL: ${result.failures.join(', ')}`
    );
    process.exitCode = 1;
    return;
  }
  console.log('Mutation PR diff verify PASS');
  process.exitCode = 0;
}

function main() {
  const [command, ...rest] = process.argv.slice(2);
  try {
    if (command === 'plan') commandPlan(rest);
    else if (command === 'run') commandRun(rest);
    else if (command === 'report') commandReport(rest);
    else if (command === 'verify') commandVerify(rest);
    else {
      throw new CliError(
        'Usage: node scripts/ci/mutation-pr-diff.mjs <plan|run|report|verify> [options]'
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
