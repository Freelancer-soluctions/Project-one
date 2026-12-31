#!/usr/bin/env node
/**
 * Per-module coverage floors generator (change
 * `ci-coverage-enforcement-improvements`).
 *
 * Generates one glob threshold per module under `src/modules/` for both
 * workspaces and keeps the Vitest configs and `.coverage-baseline.json` in
 * lockstep. Vitest enforces globs in aggregate; `check-coverage.mjs` enforces
 * the same globs from the config. Floors are seeded at the measured aggregate
 * of each module (rounded down to two decimals).
 *
 * Usage:
 *   node scripts/ci/coverage-module-floors.mjs [--workspace client|server]
 *     [--write] [--client-summary <path>] [--server-summary <path>]
 *     [--config <path>] [--baseline <path>]
 *
 * Without `--write` it prints the proposed thresholds. With `--write` it
 * rewrites both configs and the versioned baseline.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const METRICS = ['statements', 'branches', 'functions', 'lines'];
const WORKSPACES = {
  client: {
    root: join(ROOT, 'apps', 'client'),
    summary: join(ROOT, 'apps', 'client', 'coverage', 'coverage-summary.json'),
    config: join(ROOT, 'apps', 'client', 'vitest.config.js'),
  },
  server: {
    root: join(ROOT, 'apps', 'server'),
    summary: join(
      ROOT,
      'apps',
      'server',
      'tests',
      'coverage',
      'coverage-summary.json'
    ),
    config: join(ROOT, 'apps', 'server', 'vitest.config.ts'),
  },
};
const START_MARKER = '// coverage-module-floors:start';
const END_MARKER = '// coverage-module-floors:end';
const MODULE_FLOOR_PATTERN = /^src\/modules\/[^/]+\/\*\*$/;

function normalizePath(value) {
  return String(value).replaceAll('\\', '/').replace(/^\.\//, '');
}

function workspaceRelative(key, workspaceRoot) {
  const raw = String(key);
  if (/^(?:[A-Za-z]:[\\/]|[\\/])/.test(raw)) {
    return normalizePath(relative(workspaceRoot, raw));
  }
  let normalized = normalizePath(raw);
  const prefix = `apps/${workspaceRoot.replaceAll('\\', '/').split('/').filter(Boolean).at(-1)}/`;
  if (normalized.startsWith(prefix))
    normalized = normalized.slice(prefix.length);
  return normalized;
}

export function listModules(workspaceRoot) {
  const modulesDir = join(workspaceRoot, 'src', 'modules');
  if (!existsSync(modulesDir)) return [];
  return readdirSync(modulesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink())
    .map((entry) => entry.name)
    .sort();
}

function roundDown(value) {
  return Math.floor(value * 100) / 100;
}

/** Aggregate coverage totals per module directory from a coverage summary. */
export function aggregateModuleCoverage({ summary, workspaceRoot }) {
  const modules = listModules(workspaceRoot);
  const raw = Object.fromEntries(
    modules.map((name) => [
      name,
      Object.fromEntries(
        METRICS.map((metric) => [metric, { total: 0, covered: 0 }])
      ),
    ])
  );
  for (const [key, entry] of Object.entries(summary ?? {})) {
    if (key === 'total' || !entry) continue;
    const rel = workspaceRelative(key, workspaceRoot);
    const match = rel.match(/^src\/modules\/([^/]+)\//);
    if (!match || !raw[match[1]]) continue;
    for (const metric of METRICS) {
      raw[match[1]][metric].total += entry?.[metric]?.total ?? 0;
      raw[match[1]][metric].covered += entry?.[metric]?.covered ?? 0;
    }
  }
  const result = {};
  for (const name of modules) {
    result[name] = {};
    for (const metric of METRICS) {
      const { total, covered } = raw[name][metric];
      result[name][metric] =
        total === 0 ? 0 : roundDown((covered / total) * 100);
    }
  }
  return result;
}

export function renderModuleThresholds(modules, indent = '          ') {
  const lines = [
    `${indent.slice(0, Math.max(0, indent.length - 2))}${START_MARKER}`,
  ];
  for (const [name, floors] of Object.entries(modules)) {
    lines.push(`${indent}'src/modules/${name}/**': {`);
    for (const metric of METRICS) {
      lines.push(`${indent}  ${metric}: ${floors[metric]},`);
    }
    lines.push(`${indent}},`);
  }
  lines.push(`${indent.slice(0, Math.max(0, indent.length - 2))}${END_MARKER}`);
  return lines.join('\n');
}

/** Insert or replace the module floor block inside `coverage.thresholds`. */
export function upsertModuleThresholds(
  configText,
  modules,
  indent = '          '
) {
  const block = renderModuleThresholds(modules, indent);
  const start = configText.indexOf(START_MARKER);
  const end = configText.indexOf(END_MARKER);
  if (start >= 0 && end > start) {
    const lineStart = configText.lastIndexOf('\n', start) + 1;
    const lineEnd = configText.indexOf('\n', end);
    const after = lineEnd === -1 ? configText.length : lineEnd + 1;
    return `${configText.slice(0, lineStart)}${block}\n${configText.slice(after)}`;
  }
  const lines = configText.split('\n');
  const thresholdStart = lines.findIndex((line) =>
    /\bthresholds\s*:\s*\{/.test(line)
  );
  if (thresholdStart < 0) {
    throw new Error('coverage.thresholds block not found in config');
  }
  let depth = 0;
  let insertAt = -1;
  for (let i = thresholdStart; i < lines.length; i++) {
    const line = lines[i];
    for (const char of line) {
      if (char === '{') depth++;
      else if (char === '}') depth--;
    }
    if (depth <= 0 && i >= thresholdStart) {
      insertAt = i;
      break;
    }
  }
  if (insertAt < 0)
    throw new Error('could not find end of coverage.thresholds');
  const before = lines.slice(0, insertAt);
  const after = lines.slice(insertAt);
  return [...before, block, ...after].join('\n');
}

/** Keep baseline globs in lockstep with the generated config floors. */
export function applyModuleFloorsToBaseline(baseline, workspace, modules) {
  baseline.thresholds ??= {};
  baseline.thresholds[workspace] ??= {};
  const thresholds = baseline.thresholds[workspace];
  for (const key of Object.keys(thresholds)) {
    if (MODULE_FLOOR_PATTERN.test(key)) delete thresholds[key];
  }
  const ordered = Object.keys(modules).sort();
  for (const name of ordered) {
    const floors = modules[name];
    thresholds[`src/modules/${name}/**`] = Object.fromEntries(
      METRICS.map((metric) => [metric, floors[metric]])
    );
  }
  return baseline;
}

function parseArgs(argv) {
  const options = {
    workspaces: ['client', 'server'],
    write: false,
    clientSummary: WORKSPACES.client.summary,
    serverSummary: WORKSPACES.server.summary,
    config: null,
    baseline: join(ROOT, '.coverage-baseline.json'),
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--write') options.write = true;
    else if (arg === '--workspace') {
      const value = argv[++i];
      if (!WORKSPACES[value])
        throw new Error('workspace must be client or server');
      options.workspaces = [value];
    } else if (arg === '--client-summary')
      options.clientSummary = resolve(argv[++i]);
    else if (arg === '--server-summary')
      options.serverSummary = resolve(argv[++i]);
    else if (arg === '--config') options.config = resolve(argv[++i]);
    else if (arg === '--baseline') options.baseline = resolve(argv[++i]);
    else throw new Error(`unknown argument: ${arg}`);
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const baselinePath = options.baseline;
  let baseline = null;
  if (options.write) {
    baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
  }
  for (const workspace of options.workspaces) {
    const meta = WORKSPACES[workspace];
    const summaryPath =
      workspace === 'client' ? options.clientSummary : options.serverSummary;
    if (!existsSync(summaryPath)) {
      throw new Error(`coverage summary not found: ${summaryPath}`);
    }
    const summary = JSON.parse(readFileSync(summaryPath, 'utf8'));
    const modules = aggregateModuleCoverage({
      summary,
      workspaceRoot: meta.root,
    });
    const moduleCount = Object.keys(modules).length;
    if (moduleCount === 0) throw new Error(`no modules found for ${workspace}`);
    console.log(
      `\n${workspace}: ${moduleCount} module(s)\n${JSON.stringify(modules, null, 2)}`
    );
    if (options.write) {
      const configPath =
        options.config && options.workspaces.length === 1
          ? options.config
          : meta.config;
      const text = readFileSync(configPath, 'utf8');
      writeFileSync(configPath, upsertModuleThresholds(text, modules));
      applyModuleFloorsToBaseline(baseline, workspace, modules);
    }
  }
  if (options.write) {
    writeFileSync(baselinePath, `${JSON.stringify(baseline, null, 2)}\n`);
    console.log(`\n✅ Updated module floors (${baselinePath}).`);
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    await main();
  } catch (error) {
    console.error(`❌ ${error.message}`);
    process.exit(1);
  }
}
