#!/usr/bin/env node

/**
 * Enforce coverage thresholds from a workspace vitest.config.js against the
 * generated coverage-summary.json. Used by the ci-quality-dag Stage 4
 * coverage jobs (client-coverage, server-coverage) and by the local
 * `npm run coverage:check` command.
 *
 * It enforces the global and glob threshold semantics configured for the
 * workspace, and is the pipeline's sole per-file enforcer:
 *   - global thresholds are compared against `summary.total`
 *   - glob thresholds are compared against the aggregate of matched files
 *   - `perFile: true` inside a glob compares EVERY matched file (Vitest 5.1.2
 *     ignores this option inside globs; this script is its sole enforcer)
 *   - a negative threshold means "at most N uncovered items", not a percentage
 *
 * Paths: Vitest matches glob patterns against each file's path relative to the
 * project root, but `coverage-summary.json` keys are absolute OS paths (with
 * backslashes on Windows). Keys are therefore normalized to workspace-relative
 * forward-slash form before matching, so the verdict is identical on Windows and
 * POSIX.
 *
 * Usage:
 *   node scripts/ci/check-coverage.mjs <workspace> [coverageDir] [--advisory]
 *     [--type unit|integration] [--policy <path>] [--critical-paths <path>]
 *
 *   <workspace>   path to the workspace, e.g. apps/client
 *   [coverageDir] optional override for the coverage directory
 *                 (defaults to <workspace>/coverage)
 *   --advisory    D18 diff-scoped mode: print every line tagged `[advisory]`
 *                 plus a `::notice::` annotation and ALWAYS exit 0, so a
 *                 diff-limited report never fails the job. Strict mode (the
 *                 default) is unchanged and is the only one that gates.
 *   --type        test type this verdict applies to: unit (default) or
 *                 integration. Thresholds are never mixed across types.
 *   --policy      coverage policy with objectives + per-type threshold sets
 *                 (defaults to <repo>/.coverage-policy.json).
 *   --critical-paths  override the critical-path inventory file.
 *
 * Exit codes:
 *   0  coverage meets thresholds (or any outcome in --advisory mode)
 *   1  coverage below thresholds, EMPTY report, or report/config missing
 *   2  usage error (never masked by --advisory)
 */
import { appendFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// `URL` is used for file-path resolution. ESLint's `no-undef` treats it as
// undeclared in ESM configs, so we declare it explicitly (Node 22 ships a
// built-in `URL`; the polyfill covers runtimes that lack it).
if (typeof globalThis.URL === 'undefined') {
  globalThis.URL = class URL {
    constructor() {
      this.href = '';
      this.origin = '';
      this.protocol = '';
      this.username = '';
      this.password = '';
      this.host = '';
      this.hostname = '';
      this.port = '';
      this.pathname = '';
      this.search = '';
      this.hash = '';
    }
    toString() {
      return this.href;
    }
    toJSON() {
      return this.href;
    }
  };
}
import { join, resolve, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  evaluateCriticalPathCoverage,
  validateCriticalPaths,
} from './coverage-critical-paths.mjs';
import {
  TEST_TYPES,
  loadCoveragePolicy,
  objectiveLine,
  selectThresholds,
  validateObjective,
} from './coverage-policy.mjs';

const argv = process.argv.slice(2);
const advisory = argv.includes('--advisory');
let criticalPathsFile;
let policyFile;
let type = 'unit';
const positional = [];
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  if (arg === '--advisory') continue;
  if (arg === '--critical-paths') {
    criticalPathsFile = argv[++i];
    continue;
  }
  if (arg.startsWith('--critical-paths=')) {
    criticalPathsFile = arg.slice('--critical-paths='.length);
    continue;
  }
  if (arg === '--type') {
    type = argv[++i];
    continue;
  }
  if (arg.startsWith('--type=')) {
    type = arg.slice('--type='.length);
    continue;
  }
  if (arg === '--policy') {
    policyFile = argv[++i];
    continue;
  }
  if (arg.startsWith('--policy=')) {
    policyFile = arg.slice('--policy='.length);
    continue;
  }
  positional.push(arg);
}
const workspace = positional[0];
if (!TEST_TYPES.includes(type)) {
  console.error(
    `❌ --type must be one of: ${TEST_TYPES.join(', ')} (got ${type})`
  );
  process.exit(2);
}

// Resolve the workspace path from the repo root (where this script lives),
// not from the caller's CWD. CI always passes the absolute workspace path
// (`apps/client`, `apps/server`); a plain `client`/`server` resolves against
// the repo root so the local `npm run coverage:check -- client` and
// `npm run coverage:check -- server` commands keep working from anywhere.
const ROOT_URL = new URL('..', new URL('..', import.meta.url));
const ROOT = fileURLToPath(ROOT_URL);
const wsRoot = resolve(
  ROOT,
  workspace === 'client'
    ? 'apps/client'
    : workspace === 'server'
      ? 'apps/server'
      : workspace
);

// --advisory (D18): report the numbers but never fail. Every log line is
// tagged so it is filterable in the step summary, and ::notice:: lines are
// emitted for GitHub annotations.
if (advisory) {
  const tag =
    (orig) =>
    (...args) =>
      orig('[advisory]', ...args);
  console.log = tag(console.log.bind(console));
  console.error = tag(console.error.bind(console));
}

if (!workspace) {
  console.error(
    'Usage: node scripts/ci/check-coverage.mjs <workspace> [coverageDir] [--advisory]'
  );
  // Usage errors stay 2 even in advisory mode: nothing was evaluated.
  process.exit(2);
}

// `coverageDir` is optional and, when omitted, is discovered (see
// findCoverageDir). The workspace path `wsRoot` was already resolved above
// for the repo-root discovery step.
const coverageDir = positional[1]
  ? resolve(positional[1])
  : findCoverageDir(wsRoot);
const summaryPath = join(coverageDir, 'coverage-summary.json');

if (!existsSync(summaryPath)) {
  console.error(`❌ coverage-summary.json not found at ${summaryPath}`);
  console.error(
    '   Did the test job run with --coverage? (npm run test:coverage)'
  );
  process.exit(advisory ? 0 : 1);
}

// Integración = PRESENCE-ONLY (change `db-contract-testing-update`, G9):
// se recolecta para Sonar, no se compara contra floors (Fowler). No se cargan
// thresholds ni policy: un run de integración nunca debe fallar por el piso
// unitario. Sí se exige que el reporte exista, tenga `total` y al menos un
// fichero: un lcov vacío es dato faltante, no cobertura.
if (type === 'integration') {
  let summary;
  try {
    summary = JSON.parse(readFileSync(summaryPath, 'utf8'));
  } catch (error) {
    console.error(
      `❌ coverage-summary.json is not valid JSON: ${error.message}`
    );
    process.exit(advisory ? 0 : 1);
  }
  if (!summary?.total) {
    console.error('❌ coverage-summary.json has no "total" section');
    process.exit(advisory ? 0 : 1);
  }
  const instrumented = Object.keys(summary).filter((k) => k !== 'total');
  if (!instrumented.length) {
    console.error(`❌ empty coverage report (0 files) at ${summaryPath}`);
    if (advisory) {
      console.log(
        '::notice::empty integration coverage report ignored (advisory)'
      );
      process.exit(0);
    }
    process.exit(1);
  }
  const workspaceIdForBranch =
    workspace === 'client' || workspace === 'server'
      ? workspace
      : wsRoot.split(/[\\/]/).filter(Boolean).at(-1);
  const integrationPolicyPath = policyFile
    ? resolve(policyFile)
    : join(ROOT, '.coverage-policy.json');
  let integrationThresholdsDeclared = false;
  try {
    const policy = JSON.parse(readFileSync(integrationPolicyPath, 'utf8'));
    integrationThresholdsDeclared = Boolean(
      policy?.thresholds?.[workspaceIdForBranch]?.integration
    );
  } catch {
    // A missing/corrupt policy is handled by the main loader below; without a
    // declared integration set the report stays presence-only.
  }
  if (!integrationThresholdsDeclared) {
    console.log(
      `✅ Integration coverage report present (${instrumented.length} file(s)) — presence-only, lcov for Sonar: ${summaryPath}`
    );
    process.exit(0);
  }
  console.log(
    `Integration coverage thresholds declared in ${integrationPolicyPath} — enforcing with guard`
  );
}

// Locate a real coverage-summary.json when no explicit directory was given.
// CI always passes one (server: apps/server/tests/coverage, client:
// apps/client/coverage). The default matters locally for `npm run
// coverage:check -- client` (artifact at apps/client/coverage) and for a
// server vitest config that does not override reportsDirectory.
function findCoverageDir(root) {
  const candidates = [
    join(root, 'coverage'),
    join(root, 'tests', 'coverage'),
    ...readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => join(root, d.name)),
  ];
  for (const dir of candidates) {
    if (existsSync(join(dir, 'coverage-summary.json'))) return dir;
  }
  return candidates[0];
}

// Load thresholds from the workspace vitest config (single source of truth).
// Server is .ts (TS migration), client is still .js — resolve with .ts-first fallback.
const configCandidates = ['vitest.config.ts', 'vitest.config.js'].map((f) =>
  join(wsRoot, f)
);
const configFile = configCandidates.find((p) => existsSync(p));
if (!configFile) {
  console.error(
    `❌ No vitest.config.{ts,js} found in ${workspace}: expected one of ${configCandidates.join(', ')}`
  );
  process.exit(advisory ? 0 : 1);
}
const configUrl = pathToFileURL(configFile).href;
let config;
try {
  ({ default: config } = await import(configUrl));
} catch (err) {
  console.error(`❌ Failed to load ${configFile}: ${err.message}`);
  process.exit(advisory ? 0 : 1);
}

const thresholds = config?.test?.coverage?.thresholds;
if (!thresholds) {
  console.error(`❌ No coverage.thresholds found in ${configFile}`);
  process.exit(advisory ? 0 : 1);
}

const workspaceId =
  workspace === 'client' || workspace === 'server'
    ? workspace
    : wsRoot.split(/[\\/]/).filter(Boolean).at(-1);

// Objective + per-type thresholds live outside `coverage.thresholds` because
// Vitest would enforce any non-metric key there as a glob (D4/D5).
const coveragePolicyPath = policyFile
  ? resolve(policyFile)
  : join(ROOT, '.coverage-policy.json');
const {
  policy,
  errors: coveragePolicyErrors,
  warnings: coveragePolicyWarnings,
} = loadCoveragePolicy(coveragePolicyPath);
if (coveragePolicyErrors.length) {
  for (const error of coveragePolicyErrors) console.error(`❌ ${error}`);
  process.exit(advisory ? 0 : 1);
}
for (const warning of coveragePolicyWarnings) console.log(`⚠️  ${warning}`);

const selection = selectThresholds({
  policy,
  workspace: workspaceId,
  type,
  flatThresholds: thresholds,
});
if (selection.error) {
  console.error(`❌ ${selection.error}`);
  process.exit(advisory ? 0 : 1);
}
const effectiveThresholds = selection.thresholds;
console.log(
  `Test type: ${type} (${selection.source}${selection.fallback ? ', flat fallback' : ''})`
);

const objective = policy?.objectives?.[workspaceId];
const objectiveErrors = validateObjective({
  objective,
  thresholds: effectiveThresholds,
});
if (objectiveErrors.length) {
  for (const error of objectiveErrors) console.error(`❌ ${error}`);
  process.exit(advisory ? 0 : 1);
}

const policyPath = criticalPathsFile
  ? resolve(criticalPathsFile)
  : join(ROOT, '.coverage-critical-paths.json');
let criticalPathPolicy = { version: 1, paths: [] };
try {
  criticalPathPolicy = JSON.parse(readFileSync(policyPath, 'utf8'));
} catch (err) {
  console.error(
    `❌ Failed to load critical-path policy ${policyPath}: ${err.message}`
  );
  process.exit(advisory ? 0 : 1);
}
// Critical-path floors are unit thresholds; integration runs only enforce the
// declared integration threshold set from the coverage policy.
const policyErrors =
  type === 'unit'
    ? validateCriticalPaths(
        {
          ...criticalPathPolicy,
          paths: criticalPathPolicy.paths?.filter(
            (entry) => entry.workspace === workspaceId
          ),
          criticalRoots: criticalPathPolicy.criticalRoots?.filter(
            (entry) => entry.workspace === workspaceId
          ),
        },
        {
          workspaceConfigs: { [workspaceId]: config },
          workspaceRoots: { [workspaceId]: wsRoot },
        }
      )
    : [];
if (policyErrors.length) {
  for (const error of policyErrors) console.error(`❌ ${error}`);
  process.exit(advisory ? 0 : 1);
}

const summary = JSON.parse(readFileSync(summaryPath, 'utf8'));
if (!summary.total) {
  console.error('❌ coverage-summary.json has no "total" section');
  process.exit(advisory ? 0 : 1);
}

const METRICS = ['statements', 'branches', 'functions', 'lines'];
let failed = false;

// `100: true` is Vitest's shortcut for all four metrics at 100.
const numericThresholds = {};
if (effectiveThresholds['100'] === true) {
  for (const m of METRICS) numericThresholds[m] = 100;
} else {
  for (const m of METRICS) {
    if (typeof effectiveThresholds[m] === 'number') {
      numericThresholds[m] = effectiveThresholds[m];
    }
  }
}

const globThresholds = Object.entries(effectiveThresholds).filter(
  ([key]) =>
    !METRICS.includes(key) && !['100', 'perFile', 'autoUpdate'].includes(key)
);

// Files keyed by their workspace-relative, forward-slash path (D3).
const files = Object.keys(summary)
  .filter((k) => k !== 'total')
  .map((key) => ({
    rel: relative(wsRoot, key).split(sep).join('/'),
    metrics: summary[key],
  }));

// An empty report (0 files) is missing data, not 100% coverage: strict mode
// must fail on it (a vacuous green would defeat the tripwire), advisory mode
// reports it and exits 0 (D18).
if (!files.length) {
  console.error(`❌ empty coverage report (0 files) at ${summaryPath}`);
  console.error(
    '   No files to evaluate — treat as missing data, never as passing.'
  );
  if (advisory) {
    console.log(
      '::notice::empty coverage report — thresholds deferred to full-suite (D18)'
    );
  }
  process.exit(advisory ? 0 : 1);
}

// Vitest-compatible glob subset: `**`, `*` (never crosses `/`), `?`, literals.
function toRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      re += '.*';
      i++;
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

// Percentage, mirroring Vitest: a file with nothing to instrument counts as 100.
const pct = (v) => (v.total === 0 ? 100 : v.pct);

function aggregate(list, metric) {
  const total = list.reduce((a, f) => a + f.metrics[metric].total, 0);
  const covered = list.reduce((a, f) => a + f.metrics[metric].covered, 0);
  return total === 0 ? 100 : Math.floor((covered / total) * 10000) / 100;
}

function uncovered(list, metric) {
  return list.reduce(
    (a, f) => a + f.metrics[metric].total - f.metrics[metric].covered,
    0
  );
}

// A positive threshold is a minimum percentage; a negative one caps uncovered items.
function verdict(label, threshold, measured, uncoveredCount) {
  const ok =
    threshold < 0 ? uncoveredCount <= -threshold : measured >= threshold;
  const detail =
    threshold < 0
      ? `${uncoveredCount} uncovered (max ${-threshold})`
      : `${measured}% (threshold ${threshold}%)`;
  return { ok, detail, label };
}

console.log(`Coverage guard: ${workspaceId} (${type}) — ${summaryPath}\n`);

// ---- Global floor -------------------------------------------------------
console.log('Workspace totals:');
for (const [metric, threshold] of Object.entries(numericThresholds)) {
  const r = verdict(
    metric,
    threshold,
    pct(summary.total[metric]),
    uncovered(files, metric)
  );
  console.log(`  ${r.ok ? '✅' : '❌'} ${r.detail}`);
  const target = objectiveLine({
    metric,
    target: objective?.[metric],
    measured: pct(summary.total[metric]),
    floor: effectiveThresholds[metric],
  });
  if (target) console.log(`      ${target}`);
  if (!r.ok) {
    failed = true;
    const contributors = files
      .map((file) => ({
        path: file.rel,
        uncovered: file.metrics[metric].total - file.metrics[metric].covered,
      }))
      .filter((file) => file.uncovered > 0)
      .sort((a, b) => b.uncovered - a.uncovered || a.path.localeCompare(b.path))
      .slice(0, 5);
    console.error(`  Global ${metric} floor contributors:`);
    if (!contributors.length) {
      console.error('    (no per-file uncovered items found in the report)');
    } else {
      for (const file of contributors) {
        console.error(`    - ${file.path}: ${file.uncovered} uncovered`);
      }
    }
  }
}

// Objective (display-only) is also published to the CI step summary; it never
// participates in the verdict below.
if (process.env.GITHUB_STEP_SUMMARY && objective) {
  const rows = METRICS.map((metric) => {
    const measured = pct(summary.total[metric]);
    const floor = effectiveThresholds[metric];
    const target = objective[metric];
    const state =
      typeof target === 'number' && measured >= target
        ? 'met'
        : `${Math.round((target - measured) * 100) / 100}pp to go`;
    return `| ${metric} | ${measured}% | ${floor ?? '—'}% | ${target}% | ${state} |`;
  });
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    [
      `### Coverage objective — ${workspaceId} (${type})`,
      '',
      '| Metric | Measured | Floor | Objective | Status |',
      '| --- | ---: | ---: | ---: | --- |',
      ...rows,
      '',
      'The objective is display-only; the verdict depends only on the floor.',
      '',
    ].join('\n')
  );
}

// Top-level `perFile`: every file must clear the per-file minimums.
if (effectiveThresholds.perFile) {
  const perFile =
    effectiveThresholds.perFile === true
      ? numericThresholds
      : effectiveThresholds.perFile;
  const entries = Object.entries(perFile).filter(([k]) => METRICS.includes(k));
  console.log('\nPer-file thresholds:');
  if (!entries.length) {
    console.log('  (no per-file metrics configured)');
  } else {
    let breaches = 0;
    for (const f of files) {
      for (const [metric, threshold] of entries) {
        const r = verdict(
          `${f.rel} ${metric}`,
          threshold,
          pct(f.metrics[metric]),
          f.metrics[metric].total - f.metrics[metric].covered
        );
        if (!r.ok) {
          console.log(`  ❌ ${r.label}: ${r.detail}`);
          breaches++;
        }
      }
    }
    if (breaches) {
      console.log(`  ${breaches} per-file breach(es)`);
      failed = true;
    } else {
      console.log(
        `  ✅ all ${files.length} file(s) meet their per-file minimums`
      );
    }
  }
}

// ---- Granularity by glob ------------------------------------------------
for (const [glob, spec] of globThresholds) {
  const matched = files.filter((f) => toRegExp(glob).test(f.rel));
  console.log(`\nGlob \`${glob}\` (${matched.length} file(s)):`);
  if (!matched.length) {
    const message = 'no files matched — declared threshold cannot be evaluated';
    if (advisory) {
      console.log(`  ⚠️  ${message}`);
    } else {
      console.error(`  ❌ ${message}`);
      failed = true;
    }
    continue;
  }

  const gNumeric = {};
  if (spec['100'] === true) {
    for (const m of METRICS) gNumeric[m] = 100;
  } else {
    for (const m of METRICS) {
      if (typeof spec[m] === 'number') gNumeric[m] = spec[m];
    }
  }

  for (const [metric, threshold] of Object.entries(gNumeric)) {
    const r = verdict(
      metric,
      threshold,
      aggregate(matched, metric),
      uncovered(matched, metric)
    );
    console.log(`  ${r.ok ? '✅' : '❌'} aggregate ${metric}: ${r.detail}`);
    if (!r.ok) failed = true;
  }

  // Workspace configs keep this off to avoid applying global thresholds to each file.
  if (spec.perFile) {
    const perFile = spec.perFile === true ? gNumeric : spec.perFile;
    const entries = Object.entries(perFile).filter(([k]) =>
      METRICS.includes(k)
    );
    let breaches = 0;
    for (const f of matched) {
      for (const [metric, threshold] of entries) {
        const r = verdict(
          `${f.rel} ${metric}`,
          threshold,
          pct(f.metrics[metric]),
          f.metrics[metric].total - f.metrics[metric].covered
        );
        if (!r.ok) {
          console.log(`  ❌ ${r.label}: ${r.detail}`);
          breaches++;
        }
      }
    }
    if (breaches) {
      console.log(`  ${breaches} per-file breach(es) inside this glob`);
      failed = true;
    } else if (entries.length) {
      console.log(
        `  ✅ all ${matched.length} file(s) meet the glob's per-file minimums`
      );
    }
  }
}

// ---- Critical business paths -------------------------------------------
const enforcedCriticalPaths =
  type === 'unit'
    ? criticalPathPolicy.paths.filter(
        (entry) =>
          entry.workspace === workspaceId && entry.status === 'enforced'
      )
    : [];
const exemptCriticalPaths =
  type === 'unit'
    ? criticalPathPolicy.paths.filter(
        (entry) => entry.workspace === workspaceId && entry.status === 'exempt'
      )
    : [];
if (enforcedCriticalPaths.length || exemptCriticalPaths.length) {
  console.log(
    `\nCritical paths (${enforcedCriticalPaths.length} enforced, ${exemptCriticalPaths.length} exempt):`
  );
  const exemptionGroups = new Map();
  for (const entry of exemptCriticalPaths) {
    const group = entry.path.split('/').slice(0, 3).join('/');
    const existing = exemptionGroups.get(group);
    if (existing) existing.count++;
    else exemptionGroups.set(group, { entry, count: 1 });
  }
  for (const [group, { entry, count }] of exemptionGroups) {
    console.log(
      `  ⚠️  ${group}/: ${count} source path(s) exempt until ${entry.expiresAt} (${entry.owner}) — ${entry.reason}`
    );
  }
  const missingFloors = enforcedCriticalPaths.filter(
    (entry) => !effectiveThresholds[entry.path]
  );
  for (const entry of missingFloors) {
    console.error(
      `  ❌ ${entry.path} is enforced but has no coverage floor in the ${type} threshold set`
    );
    failed = true;
  }
  const breaches = missingFloors.length
    ? []
    : evaluateCriticalPathCoverage({
        policy: criticalPathPolicy,
        workspace: workspaceId,
        files,
        thresholds: effectiveThresholds,
      });
  for (const breach of breaches) {
    console.error(
      `  ❌ ${breach.path} ${breach.metric}: ${breach.reason} (measured ${breach.measured}, floor ${breach.threshold})`
    );
    failed = true;
  }
  if (!breaches.length && enforcedCriticalPaths.length) {
    console.log('  ✅ all enforced critical-path floors pass');
  }
}

console.log('');
if (failed) {
  if (advisory) {
    console.log(
      '::notice::coverage below thresholds — deferred to full-suite by D18'
    );
    process.exit(0);
  }
  console.error(`❌ Coverage below ${type} thresholds for ${workspace}`);
  process.exit(1);
}
if (advisory) {
  console.log(`::notice::coverage meets ${type} thresholds (advisory)`);
}
console.log(`✅ Coverage meets ${type} thresholds for ${workspace}`);
