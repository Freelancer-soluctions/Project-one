#!/usr/bin/env node

/**
 * Orquestación del mutation testing nocturno (change `ci-mutation-testing`).
 *
 * Centraliza las decisiones que van antes del full sweep de Stryker:
 *  - skip si no hay commits nuevos desde el último run (SHA cacheado);
 *  - full-force semanal en domingo (UTC) y en `workflow_dispatch` con force;
 *  - invalidación por cambios en lockfile, configs Stryker/Vitest, versiones
 *    (package.json/lockfile) o quarantine, detectada con
 *    `git diff --name-only <last-run-sha>..HEAD`;
 *  - salida determinista para GitHub Actions (`skip`, `force_full`, `reason`).
 *
 * El workflow encadena: `shard-plan` (preflight + plan) → `mutation-dry-run`
 * (suite unitaria + Stryker `--dryRunOnly`) → `mutation-shard` (matrix) →
 * `mutation-merge` (merge + baseline + alerta) → `record-last-run` (cache del
 * SHA solo si el run terminó en verde) → `dead-man-ping` (siempre en schedule,
 * también cuando se skippea).
 *
 * Usage:
 *   node scripts/ci/mutation-nightly.mjs plan [--last-run-file <path>]
 *     [--head <sha>] [--force true|false] [--now ISO]
 *     [--out reports/mutation/preflight.json] [--github-output <path>]
 *     [--github-summary]
 *   node scripts/ci/mutation-nightly.mjs verify
 *
 * Exit codes:
 *   0  ok / verify PASS
 *   1  verify FAIL / error de ejecución
 *   2  uso inválido
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const WORKFLOW_PATH = '.github/workflows/coverage-mutation-nightly.yml';
const CONFIG_PATH = '.config/stryker.config.mjs';
const VITEST_CONFIG_PATH = 'apps/server/vitest.mutation.config.ts';
const BASELINE_SCRIPT_PATH = 'scripts/ci/mutation-baseline.mjs';
const SHARDING_SCRIPT_PATH = 'scripts/ci/mutation-sharding.mjs';
const DOC_PATH = 'docs/ci-cd/mutation-testing.md';
const TRACEABILITY_PATH = 'docs/traceability/ci-mutation-testing.md';
const PIPELINE_PATH = 'docs/ci-cd/ci-cd-pipeline-empresarial.md';

export const DEFAULT_LAST_RUN_FILE = '.cache/mutation/last-run-sha';
export const DEFAULT_PREFLIGHT_OUT = 'reports/mutation/preflight.json';
export const PIPELINE_MARK = 'ci-mutation-testing [BLOCKING] (exists)';
export const CRON_UTC = '17 2 * * *';

export const INVALIDATION_TRIGGERS = [
  {
    name: 'lockfile',
    match: (file) =>
      file === 'package-lock.json' ||
      file === 'npm-shrinkwrap.json' ||
      file.endsWith('/package-lock.json') ||
      file.endsWith('/npm-shrinkwrap.json'),
  },
  {
    name: 'stryker-config',
    match: (file) =>
      file === '.config/stryker.config.mjs' ||
      file === '.config/stryker.pr.config.mjs',
  },
  {
    name: 'vitest-config',
    match: (file) =>
      file === 'apps/server/vitest.mutation.config.ts' ||
      file.startsWith('config/vitest/'),
  },
  {
    name: 'vitest-version',
    match: (file) =>
      file === 'package.json' || file === 'apps/server/package.json',
  },
  {
    name: 'quarantine',
    match: (file) =>
      file === '.github/flaky-quarantine.yml' ||
      file === 'scripts/ci/quarantine-exclude.mjs',
  },
];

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

export function isValidSha(value) {
  return typeof value === 'string' && /^[0-9a-f]{7,40}$/i.test(value.trim());
}

export function detectInvalidation(changedFiles = []) {
  const matched = new Map();
  for (const raw of changedFiles) {
    const file = normalizeRepoPath(raw);
    if (!file) continue;
    for (const trigger of INVALIDATION_TRIGGERS) {
      if (!trigger.match(file)) continue;
      if (!matched.has(trigger.name)) matched.set(trigger.name, new Set());
      matched.get(trigger.name).add(file);
    }
  }
  return INVALIDATION_TRIGGERS.filter((trigger) =>
    matched.has(trigger.name)
  ).map((trigger) => ({
    trigger: trigger.name,
    paths: [...matched.get(trigger.name)].sort(),
  }));
}

function utcDay(now) {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`fecha inválida para preflight: ${String(now)}`);
  }
  return date.getUTCDay();
}

/**
 * Decide run/skip y full-force sin efectos secundarios (unit-testable).
 *
 * Orden de decisión:
 *  1. sin último SHA válido → run full (`no-last-run-sha`/`invalid-last-run-sha`);
 *  2. force manual → run full (`manual-force`);
 *  3. domingo UTC → run full (`weekly-sunday`, aunque no haya commits nuevos);
 *  4. mismo SHA → skip (`no-new-commits`);
 *  5. cambio invalidante → run full (`invalidation:<triggers>`);
 *  6. commits nuevos → run incremental (`new-commits`).
 */
export function derivePreflight({
  lastRunSha = null,
  head = '',
  changedFiles = [],
  now = new Date(),
  force = false,
} = {}) {
  const last =
    typeof lastRunSha === 'string' && lastRunSha.trim() !== ''
      ? lastRunSha.trim()
      : null;
  const headSha = String(head ?? '').trim();
  const weeklySunday = utcDay(now) === 0;
  const validLast = isValidSha(last);

  if (!validLast) {
    return {
      skip: false,
      forceFull: true,
      reason: last ? 'invalid-last-run-sha' : 'no-last-run-sha',
      weeklySunday,
      invalidations: [],
      lastRunSha: last,
      head: headSha,
    };
  }

  const invalidations =
    last === headSha ? [] : detectInvalidation(changedFiles);

  if (force) {
    return {
      skip: false,
      forceFull: true,
      reason: 'manual-force',
      weeklySunday,
      invalidations,
      lastRunSha: last,
      head: headSha,
    };
  }
  if (weeklySunday) {
    return {
      skip: false,
      forceFull: true,
      reason: 'weekly-sunday',
      weeklySunday,
      invalidations,
      lastRunSha: last,
      head: headSha,
    };
  }
  if (last === headSha) {
    return {
      skip: true,
      forceFull: false,
      reason: 'no-new-commits',
      weeklySunday,
      invalidations: [],
      lastRunSha: last,
      head: headSha,
    };
  }
  if (invalidations.length > 0) {
    const names = invalidations.map((entry) => entry.trigger).join(',');
    return {
      skip: false,
      forceFull: true,
      reason: `invalidation:${names}`,
      weeklySunday,
      invalidations,
      lastRunSha: last,
      head: headSha,
    };
  }
  return {
    skip: false,
    forceFull: false,
    reason: 'new-commits',
    weeklySunday,
    invalidations: [],
    lastRunSha: last,
    head: headSha,
  };
}

/**
 * Envuelve `derivePreflight` con el caso de fallo de `git diff`: si no se pudo
 * inspeccionar el diff entre el SHA cacheado y HEAD, se fuerza un full run en
 * vez de asumir incremental o skip.
 */
export function resolvePreflight(options = {}) {
  const preflight = derivePreflight(options);
  if (
    options.diffError &&
    !preflight.skip &&
    preflight.reason === 'new-commits'
  ) {
    return {
      ...preflight,
      forceFull: true,
      reason: `git-diff-failed: ${options.diffError}`,
    };
  }
  return preflight;
}

export function readLastRunSha(filePath) {
  if (!filePath || !fs.existsSync(filePath)) return null;
  const value = fs.readFileSync(filePath, 'utf8').trim().split(/\s+/)[0];
  return value || null;
}

export function gitChangedFiles({
  root = ROOT,
  lastSha,
  head = 'HEAD',
  execFile = execFileSync,
} = {}) {
  if (!isValidSha(lastSha)) throw new Error(`SHA inválido: ${String(lastSha)}`);
  const output = execFile(
    'git',
    ['diff', '--name-only', `${lastSha}..${head}`],
    { cwd: root, encoding: 'utf8' }
  );
  return String(output ?? '')
    .split(/\r?\n/)
    .map((line) => normalizeRepoPath(line.trim()))
    .filter((line) => Boolean(line) && line !== '.');
}

export function gitHead({ root = ROOT, execFile = execFileSync } = {}) {
  return String(
    execFile('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' })
  ).trim();
}

export function renderPreflightSummary({
  preflight,
  lastRunSha = preflight.lastRunSha,
  head = preflight.head,
}) {
  const lines = ['## Mutation nightly preflight', ''];
  lines.push(
    `- **Decision:** ${preflight.skip ? 'skip' : 'run'} — ${preflight.reason}`
  );
  lines.push(`- **Head:** ${head ? `\`${head}\`` : 'n/a'}`);
  lines.push(
    `- **Last run SHA:** ${lastRunSha ? `\`${lastRunSha}\`` : 'none'}`
  );
  lines.push(`- **Force full:** ${preflight.forceFull ? 'yes' : 'no'}`);
  lines.push(`- **Weekly Sunday:** ${preflight.weeklySunday ? 'yes' : 'no'}`);
  if (preflight.invalidations.length > 0) {
    lines.push(
      `- **Invalidation triggers:** ${preflight.invalidations
        .map((entry) => `${entry.trigger} (${entry.paths.join(', ')})`)
        .join('; ')}`
    );
  }
  if (preflight.skip) {
    lines.push(
      '- **Heartbeat:** `dead-man-ping` runs with `if: always()` on schedule, so skipping still pings the dead-man switch.'
    );
  }
  return `${lines.join('\n')}\n`;
}

function parseArgs(argv, { values = [], booleans = [] } = {}) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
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
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, contents);
}

function parseBoolean(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string' || value.trim() === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

function commandPlan(argv) {
  const options = parseArgs(argv, {
    values: [
      '--last-run-file',
      '--head',
      '--force',
      '--now',
      '--out',
      '--github-output',
    ],
    booleans: ['--github-summary'],
  });
  const lastRunFile = path.resolve(
    ROOT,
    options['last-run-file'] || DEFAULT_LAST_RUN_FILE
  );
  const lastRunSha = readLastRunSha(lastRunFile);
  const head = options.head || process.env.GITHUB_SHA || gitHead();
  const force = parseBoolean(options.force ?? process.env.MUTATION_FORCE);
  const now = options.now ? new Date(options.now) : new Date();

  let changedFiles = [];
  let diffError = null;
  if (isValidSha(lastRunSha) && lastRunSha !== head) {
    try {
      changedFiles = gitChangedFiles({ lastSha: lastRunSha, head });
    } catch (error) {
      diffError = error instanceof Error ? error.message : String(error);
    }
  }

  const preflight = resolvePreflight({
    lastRunSha,
    head,
    changedFiles,
    now,
    force,
    diffError,
  });
  const summary = renderPreflightSummary({ preflight, lastRunSha, head });
  const outPath = path.resolve(ROOT, options.out || DEFAULT_PREFLIGHT_OUT);
  writeText(outPath, `${JSON.stringify(preflight, null, 2)}\n`);
  if (options['github-output']) {
    const outputPath = path.resolve(options['github-output']);
    writeText(
      outputPath,
      [
        `skip=${preflight.skip}`,
        `force_full=${preflight.forceFull}`,
        `reason=${preflight.reason}`,
        `weekly_sunday=${preflight.weeklySunday}`,
        '',
      ].join('\n')
    );
  }
  if (options['github-summary'] && process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  }
  console.log(summary);
}

/** Verificación offline fail-closed del change (workflow, configs, docs). */
export function verifyMutationNightly({ root = ROOT } = {}) {
  const read = (relative) => {
    const file = path.resolve(root, relative);
    return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  };
  const checks = [];
  const add = (name, ok, detail = '') =>
    checks.push({ name, ok: Boolean(ok), detail });

  const workflow = read(WORKFLOW_PATH);
  const workflowText = workflow ?? '';
  const config = read(CONFIG_PATH) ?? '';
  const vitestConfig = read(VITEST_CONFIG_PATH) ?? '';
  const baselineScript = read(BASELINE_SCRIPT_PATH) ?? '';
  const shardingScript = read(SHARDING_SCRIPT_PATH) ?? '';
  const doc = read(DOC_PATH) ?? '';
  const traceability = read(TRACEABILITY_PATH) ?? '';
  const pipeline = read(PIPELINE_PATH) ?? '';
  const script = read('scripts/ci/mutation-nightly.mjs') ?? '';

  add('workflow exists', workflow !== null, WORKFLOW_PATH);
  add(
    'cron fixed to 02:17 UTC (non-round, no 03:15)',
    workflowText.includes(`cron: '${CRON_UTC}'`) &&
      !workflowText.includes("cron: '15 3 * * *'"),
    CRON_UTC
  );
  add(
    'skip preflight reads cached last-run SHA and emits skip output',
    workflowText.includes('scripts/ci/mutation-nightly.mjs plan') &&
      workflowText.includes('.cache/mutation/last-run-sha') &&
      workflowText.includes('steps.preflight.outputs.skip') &&
      script.includes('no-new-commits'),
    'skip-if-no-commits'
  );
  add(
    'last-run SHA cache restored in plan and saved only on success',
    workflowText.includes(
      'uses: actions/cache/restore@caa296126883cff596d87d8935842f9db880ef25'
    ) &&
      workflowText.includes(
        'uses: actions/cache/save@caa296126883cff596d87d8935842f9db880ef25'
      ) &&
      workflowText.includes('mutation-last-run-') &&
      workflowText.includes('record-last-run'),
    'actions/cache/restore + actions/cache/save'
  );
  add(
    'force-full invalidation triggers via git diff --name-only',
    script.includes('gitChangedFiles') &&
      script.includes("'--name-only'") &&
      script.includes('package-lock.json') &&
      script.includes('.config/stryker.config.mjs') &&
      script.includes('apps/server/vitest.mutation.config.ts') &&
      script.includes('.github/flaky-quarantine.yml'),
    'lockfile/config/version/quarantine'
  );
  add(
    'weekly Sunday full-force run wired',
    script.includes('weeklySunday') &&
      script.includes("'weekly-sunday'") &&
      workflowText.includes('force_full'),
    'Sunday UTC'
  );
  add(
    'scope excludes generated/tests/config and noisy mutants',
    config.includes('excludedMutations') &&
      config.includes('StringLiteral') &&
      config.includes('coverageAnalysis') &&
      config.includes("'off'") &&
      config.includes('EXCLUDED_SCOPE_PATTERNS') &&
      config.includes('generated|openapi|prisma') &&
      config.includes('test|spec') &&
      script.includes('mutator.excludedMutations'),
    CONFIG_PATH
  );
  add(
    'quarantine exclusion wired into mutation run',
    vitestConfig.includes('MUTATION_QUARANTINE_EXCLUDES') &&
      shardingScript.includes('resolveMutationQuarantineExcludes') &&
      shardingScript.includes('MUTATION_QUARANTINE_EXCLUDES') &&
      shardingScript.includes('quarantine-exclude.mjs'),
    'quarantine-exclude.mjs → env → vitest.mutation.config.ts'
  );
  add(
    'incremental cache configured for stryker-incremental.json',
    workflowText.includes(
      'uses: actions/cache@caa296126883cff596d87d8935842f9db880ef25'
    ) &&
      workflowText.includes('reports/mutation/stryker-incremental.json') &&
      workflowText.includes('restore-keys:') &&
      config.includes('incremental: true') &&
      config.includes('reports/mutation/stryker-incremental.json') &&
      shardingScript.includes("'--incremental'") &&
      shardingScript.includes("'--force'"),
    'incremental + force args + actions/cache'
  );
  add(
    'dry run gate enforced before mutation shards',
    workflowText.includes('mutation-dry-run') &&
      workflowText.includes('scripts/ci/mutation-sharding.mjs dry-run') &&
      workflowText.includes('needs.mutation-dry-run.result') &&
      shardingScript.includes("'--dryRunOnly'") &&
      workflowText.includes('test:unit --workspace=apps/server'),
    'unit suite + Stryker dryRunOnly'
  );
  add(
    'alerting distinguishes score-drop vs tool-failure with owner triage',
    baselineScript.includes('classifyMutationAlert') &&
      baselineScript.includes('mutation-score-drop') &&
      baselineScript.includes('mutation-tool-failure') &&
      baselineScript.includes('mutation-baseline-rerecord') &&
      baselineScript.includes('triageSurvivors') &&
      baselineScript.includes('Owner') &&
      workflowText.includes('gh label create') &&
      workflowText.includes('gh issue create') &&
      workflowText.includes('issues: write'),
    'distinct issue labels + owner column'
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
    'dead-man heartbeat needs all jobs and pings also on skip',
    JSON.stringify(deadManNeeds) === JSON.stringify(expectedDeadManNeeds) &&
      workflowText.includes(
        "if: always() && github.event_name == 'schedule'"
      ) &&
      workflowText.includes('HEALTHCHECKS_PING_URL_COVERAGE_MUTATION_NIGHTLY'),
    'dead-man-ping'
  );
  add(
    'baseline re-record on score definition change',
    baselineScript.includes('computeScoreDefinition') &&
      baselineScript.includes('re-record') &&
      baselineScript.includes('scoreDefinition'),
    BASELINE_SCRIPT_PATH
  );
  add(
    'doc exists with pending pilot/staging validation',
    doc.includes('02:17') &&
      doc.includes('skip') &&
      doc.includes('dry run') &&
      doc.includes('quarantine') &&
      doc.includes('owner') &&
      doc.includes('pendiente'),
    DOC_PATH
  );
  add(
    'traceability exists',
    traceability.includes('ci-mutation-testing') &&
      traceability.includes('scripts/ci/mutation-nightly.mjs') &&
      traceability.includes('scripts/ci/mutation-nightly.test.mjs') &&
      traceability.includes('ci-mutation-testing'),
    TRACEABILITY_PATH
  );
  add(
    'pipeline marker present',
    pipeline.includes(PIPELINE_MARK),
    PIPELINE_PATH
  );

  const failures = checks.filter((check) => !check.ok);
  return {
    kind: 'ci-mutation-testing-verify',
    ok: failures.length === 0,
    checks,
    failures: failures.map((check) => check.name),
  };
}

function commandVerify(argv) {
  parseArgs(argv, {});
  const result = verifyMutationNightly();
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) {
    console.error(
      `Mutation nightly verify FAIL: ${result.failures.join(', ')}`
    );
    process.exitCode = 1;
    return;
  }
  console.log('Mutation nightly verify PASS');
  process.exitCode = 0;
}

function main() {
  const [command, ...rest] = process.argv.slice(2);
  try {
    if (command === 'plan') commandPlan(rest);
    else if (command === 'verify') commandVerify(rest);
    else {
      throw new CliError(
        'Usage: node scripts/ci/mutation-nightly.mjs <plan|verify> [options]'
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
