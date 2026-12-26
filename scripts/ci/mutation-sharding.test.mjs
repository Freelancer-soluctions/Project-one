import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_CONFIG,
  DEFAULT_INCREMENTAL_FILE,
  DEFAULT_SHARDS,
  MAX_SHARDS,
  buildDryRunStrykerArgs,
  buildGithubMatrix,
  buildShardPlan,
  buildShardStrykerArgs,
  fileLineCount,
  loadShardFiles,
  mergeShardReports,
  parseShardCount,
  renderShardConfig,
  resolveMutationQuarantineExcludes,
  runDryRun,
  runShard,
  verifyMutationSharding,
} from './mutation-sharding.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const SCRIPT = path.join(ROOT, 'scripts/ci/mutation-sharding.mjs');

function tempDir(prefix = 'mutation-sharding-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function runCli(args, env = {}) {
  try {
    return {
      status: 0,
      stdout: execFileSync(process.execPath, [SCRIPT, ...args], {
        cwd: ROOT,
        encoding: 'utf8',
        env: { ...process.env, ...env },
        stdio: ['ignore', 'pipe', 'pipe'],
      }),
    };
  } catch (error) {
    return {
      status: error.status,
      stdout: String(error.stdout || ''),
      stderr: String(error.stderr || ''),
    };
  }
}

function writeFixtureRoot({ files = {} } = {}) {
  const root = tempDir();
  const paths = [];
  for (const [relative, content] of Object.entries(files)) {
    const full = path.join(root, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
    paths.push({
      workspace: 'server',
      path: relative.replace(/^apps\/server\//, ''),
    });
  }
  paths.push({ workspace: 'client', path: 'src/App.jsx' });
  fs.writeFileSync(
    path.join(root, '.coverage-critical-paths.json'),
    JSON.stringify({ version: 1, paths })
  );
  return root;
}

function mutant(status, id, line = 1) {
  return {
    id,
    mutatorName: 'ConditionalExpression',
    status,
    location: {
      start: { line, column: 1 },
      end: { line, column: 10 },
    },
  };
}

function writeShardReport(root, shardId, report) {
  const dir = path.join(root, 'reports/mutation/shards', shardId);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'mutation.json'),
    JSON.stringify(report, null, 2)
  );
}

describe('loadShardFiles and parseShardCount', () => {
  it('loads only sorted server critical paths from the inventory', () => {
    const files = loadShardFiles(ROOT);
    expect(files.length).toBeGreaterThan(0);
    expect([...files].sort()).toEqual(files);
    for (const file of files) {
      expect(file.startsWith('apps/server/src/')).toBe(true);
    }
  });

  it('fails closed when the inventory is missing or has no server files', () => {
    const root = tempDir();
    expect(() => loadShardFiles(root)).toThrow(/cannot read shard inventory/);
    fs.writeFileSync(
      path.join(root, '.coverage-critical-paths.json'),
      JSON.stringify({ paths: [{ workspace: 'client', path: 'src/App.jsx' }] })
    );
    expect(() => loadShardFiles(root)).toThrow(/no mutable server files/);
  });

  it('validates shard counts and defaults to one shard (opt-in)', () => {
    expect(DEFAULT_SHARDS).toBe(1);
    expect(parseShardCount(undefined)).toBe(1);
    expect(parseShardCount('4')).toBe(4);
    expect(parseShardCount(MAX_SHARDS)).toBe(MAX_SHARDS);
    expect(() => parseShardCount(0)).toThrow(/entre 1 y/);
    expect(() => parseShardCount(MAX_SHARDS + 1)).toThrow(/entre 1 y/);
    expect(() => parseShardCount('1.5')).toThrow(/entre 1 y/);
    expect(() => parseShardCount('')).toThrow(/entre 1 y/);
  });
});

describe('buildShardPlan and matrix', () => {
  const files = {
    'apps/server/src/a.ts': 'line1\nline2\nline3\n',
    'apps/server/src/b.ts': 'one\ntwo\nthree\nfour\nfive\n',
    'apps/server/src/c.ts': 'single line',
  };

  it('splits files round-robin into balanced shards with file:1-end patterns', () => {
    const root = writeFixtureRoot({ files });
    const plan = buildShardPlan({
      root,
      shards: 2,
      now: '2026-12-23T00:00:00.000Z',
    });

    expect(plan.version).toBe(1);
    expect(plan.requestedShards).toBe(2);
    expect(plan.shardCount).toBe(2);
    expect(plan.totalFiles).toBe(3);
    expect(plan.totalPatterns).toBe(3);
    expect(plan.shards).toHaveLength(2);
    expect(plan.shards.map((shard) => shard.id)).toEqual([
      'shard-1',
      'shard-2',
    ]);
    expect(plan.shards[0].files).toEqual([
      'apps/server/src/a.ts',
      'apps/server/src/c.ts',
    ]);
    expect(plan.shards[1].files).toEqual(['apps/server/src/b.ts']);
    expect(plan.shards[0].patterns).toEqual([
      'apps/server/src/a.ts:1-3',
      'apps/server/src/c.ts:1-1',
    ]);
    expect(plan.shards[1].patterns).toEqual(['apps/server/src/b.ts:1-5']);
    expect([...plan.shards[0].files, ...plan.shards[1].files].sort()).toEqual(
      Object.keys(files).sort()
    );
  });

  it('clamps requested shards to the number of files and fails on empty sets', () => {
    const root = writeFixtureRoot({ files });
    const plan = buildShardPlan({ root, shards: 5 });
    expect(plan.requestedShards).toBe(5);
    expect(plan.shardCount).toBe(3);
    expect(() => buildShardPlan({ root, files: [] })).toThrow(
      /no hay ficheros mutables/
    );
  });

  it('counts trailing empty lines correctly', () => {
    const root = writeFixtureRoot({
      files: { 'apps/server/src/x.ts': 'a\nb\n\n' },
    });
    expect(fileLineCount(root, 'apps/server/src/x.ts')).toBe(2);
  });

  it('emits a compact fromJSON-compatible matrix', () => {
    const plan = buildShardPlan({
      files: ['apps/server/src/a.ts', 'apps/server/src/b.ts'],
      lineCounts: { 'apps/server/src/a.ts': 2, 'apps/server/src/b.ts': 4 },
      shards: 2,
    });
    const matrix = buildGithubMatrix(plan);
    expect(matrix).toEqual({
      include: [
        { shard: 1, shardCount: 2 },
        { shard: 2, shardCount: 2 },
      ],
    });
    expect(JSON.parse(JSON.stringify(matrix))).toEqual(matrix);
  });
});

describe('buildShardStrykerArgs and renderShardConfig', () => {
  it('passes incremental args and --mutate with comma-joined file:start-end ranges', () => {
    expect(
      buildShardStrykerArgs({
        patterns: ['apps/server/src/a.ts:1-3', 'apps/server/src/b.ts:1-5'],
      })
    ).toEqual([
      'run',
      DEFAULT_CONFIG,
      '--incremental',
      '--incrementalFile',
      DEFAULT_INCREMENTAL_FILE,
      '--mutate',
      'apps/server/src/a.ts:1-3,apps/server/src/b.ts:1-5',
    ]);
  });

  it('adds --force only on full-force runs', () => {
    const args = buildShardStrykerArgs(
      { patterns: ['apps/server/src/a.ts:1-3'] },
      DEFAULT_CONFIG,
      { forceFull: true }
    );
    expect(args).toContain('--incremental');
    expect(args).toContain('--force');
    expect(args.indexOf('--force')).toBeLessThan(args.indexOf('--mutate'));
  });

  it('builds dry-run args with --dryRunOnly', () => {
    const args = buildDryRunStrykerArgs();
    expect(args).toContain('--incremental');
    expect(args).toContain(DEFAULT_INCREMENTAL_FILE);
    expect(args).toContain('--dryRunOnly');
    expect(args).not.toContain('--force');
  });

  it('rejects empty shards and malformed patterns', () => {
    expect(() => buildShardStrykerArgs({ patterns: [] })).toThrow(
      /no mutate ranges/
    );
    expect(() =>
      buildShardStrykerArgs({ patterns: ['apps/server/src/a.ts'] })
    ).toThrow(/invalid shard mutate pattern/);
    expect(() =>
      buildShardStrykerArgs({
        patterns: ['apps/server/src/a.ts:1-2,b.ts:1-2'],
      })
    ).toThrow(/invalid shard mutate pattern/);
  });

  it('generates an isolated per-shard config importing the base config', () => {
    const root = writeFixtureRoot({
      files: { 'apps/server/src/a.ts': 'a\nb\n' },
    });
    fs.mkdirSync(path.join(root, '.config'), { recursive: true });
    fs.writeFileSync(
      path.join(root, '.config/stryker.config.mjs'),
      'export default { reports: true };\n'
    );
    const shard = {
      id: 'shard-2',
      index: 2,
      patterns: ['apps/server/src/a.ts:1-2'],
    };
    const generated = renderShardConfig({
      root,
      shard,
      reportDir: 'reports/mutation/shards/shard-2',
    });
    expect(generated.reportFile).toBe(
      'reports/mutation/shards/shard-2/mutation.json'
    );
    expect(generated.htmlFile).toBe(
      'reports/mutation/shards/shard-2/index.html'
    );
    const text = fs.readFileSync(generated.absoluteConfigFile, 'utf8');
    expect(text).toContain('import baseConfig from');
    expect(text).toContain('.config/stryker.config.mjs');
    expect(text).toContain('reports/mutation/shards/shard-2/mutation.json');
    expect(text).not.toContain("'reports/mutation/mutation.json'");
  });
});

describe('runShard', () => {
  it('spawns Stryker with --mutate for the selected shard and returns status', () => {
    const root = writeFixtureRoot({
      files: {
        'apps/server/src/a.ts': 'a\nb\n',
        'apps/server/src/b.ts': 'x\ny\nz\n',
      },
    });
    fs.mkdirSync(path.join(root, '.config'), { recursive: true });
    fs.writeFileSync(
      path.join(root, '.config/stryker.config.mjs'),
      'export default {};\n'
    );
    const spawn = vi.fn(() => ({ status: 0 }));
    const result = runShard({
      root,
      shard: 1,
      shards: 2,
      spawn,
      nodePath: 'node',
      strykerBin: '/fake/stryker.js',
    });
    expect(result.shard).toBe(1);
    expect(result.shardCount).toBe(2);
    expect(result.files).toEqual(['apps/server/src/a.ts']);
    expect(result.patterns).toEqual(['apps/server/src/a.ts:1-2']);
    expect(result.status).toBe(0);
    expect(spawn).toHaveBeenCalledWith(
      'node',
      ['/fake/stryker.js', ...result.args],
      expect.objectContaining({ cwd: root, stdio: 'inherit' })
    );
    expect(result.args).toContain('--mutate');
    expect(result.args).toContain('apps/server/src/a.ts:1-2');
    expect(result.args).toContain('--incremental');
    expect(result.args).not.toContain('--force');
    const generated = fs.readFileSync(
      path.join(root, result.configFile),
      'utf8'
    );
    expect(generated).toContain(result.reportFile);
  });

  it('rejects an out-of-range shard', () => {
    const root = writeFixtureRoot({
      files: { 'apps/server/src/a.ts': 'a\n' },
    });
    expect(() =>
      runShard({
        root,
        shard: 2,
        shards: 1,
        spawn: vi.fn(),
      })
    ).toThrow(/shard inválido/);
  });

  it('passes forceFull and quarantine exclusions to Stryker', () => {
    const root = writeFixtureRoot({
      files: { 'apps/server/src/a.ts': 'a\nb\n' },
    });
    fs.mkdirSync(path.join(root, '.config'), { recursive: true });
    fs.writeFileSync(
      path.join(root, '.config/stryker.config.mjs'),
      'export default {};\n'
    );
    fs.mkdirSync(path.join(root, '.github'), { recursive: true });
    fs.writeFileSync(
      path.join(root, '.github/flaky-quarantine.yml'),
      [
        'quarantine:',
        '  - test: "flaky auth test"',
        '    file: "apps/server/src/modules/auth/auth.unit.test.ts"',
        '    date: "2026-12-23"',
        '    reason: "flaky"',
        '    owner: "backend-team"',
      ].join('\n')
    );
    const spawn = vi.fn(() => ({ status: 0 }));
    const result = runShard({
      root,
      shard: 1,
      shards: 1,
      forceFull: true,
      spawn,
      nodePath: 'node',
      strykerBin: '/fake/stryker.js',
    });
    expect(result.forceFull).toBe(true);
    expect(result.args).toContain('--force');
    expect(result.quarantineExcludes.length).toBeGreaterThan(0);
    const env = spawn.mock.calls[0][2].env;
    expect(JSON.parse(env.MUTATION_QUARANTINE_EXCLUDES)).toEqual(
      result.quarantineExcludes
    );
    expect(env.MUTATION_QUARANTINE_EXCLUDES).toContain(
      '**/src/modules/auth/auth.unit.test.ts'
    );
    expect(env.FORCE_FULL).toBe('true');
  });

  it('dry run spawns Stryker with --dryRunOnly and applies quarantine exclusions', () => {
    const root = writeFixtureRoot({
      files: { 'apps/server/src/a.ts': 'a\nb\n' },
    });
    fs.mkdirSync(path.join(root, '.github'), { recursive: true });
    fs.writeFileSync(
      path.join(root, '.github/flaky-quarantine.yml'),
      [
        'quarantine:',
        '  - test: "flaky auth test"',
        '    file: "apps/server/src/modules/auth/auth.unit.test.ts"',
        '    date: "2026-12-23"',
        '    reason: "flaky"',
        '    owner: "backend-team"',
      ].join('\n')
    );
    const spawn = vi.fn(() => ({ status: 0 }));
    const result = runDryRun({
      root,
      spawn,
      nodePath: 'node',
      strykerBin: '/fake/stryker.js',
    });
    expect(result.status).toBe(0);
    expect(result.args).toContain('--dryRunOnly');
    expect(result.quarantineExcludes.length).toBeGreaterThan(0);
    expect(spawn.mock.calls[0][2].env.MUTATION_QUARANTINE_EXCLUDES).toContain(
      '**/src/modules/auth/auth.unit.test.ts'
    );
  });

  it('resolves quarantine from quarantine-exclude.mjs and fails closed on malformed entries', () => {
    const root = writeFixtureRoot({
      files: { 'apps/server/src/a.ts': 'a\n' },
    });
    expect(resolveMutationQuarantineExcludes({ root })).toEqual([]);
    fs.mkdirSync(path.join(root, '.github'), { recursive: true });
    fs.writeFileSync(
      path.join(root, '.github/flaky-quarantine.yml'),
      'quarantine:\n  - test: "missing owner"\n    file: "apps/server/src/a.unit.test.ts"\n'
    );
    expect(() => resolveMutationQuarantineExcludes({ root })).toThrow(
      /mal formado/
    );
  });
});

describe('mergeShardReports', () => {
  it('merges disjoint shard reports into one complete report', () => {
    const root = tempDir();
    writeShardReport(root, 'shard-1', {
      schemaVersion: '1.0',
      thresholds: { high: 80, low: 60, break: null },
      files: {
        'apps/server/src/a.ts': {
          mutants: [mutant('Killed', 1), mutant('Survived', 2)],
        },
      },
    });
    writeShardReport(root, 'shard-2', {
      schemaVersion: '1.0',
      thresholds: { high: 80, low: 60, break: null },
      files: {
        'apps/server/src/b.ts': {
          mutants: [mutant('Timeout', 1), mutant('NoCoverage', 2)],
        },
      },
    });

    const result = mergeShardReports({
      root,
      shards: 2,
      now: '2026-12-23T00:00:00.000Z',
    });
    expect(result.ok).toBe(true);
    expect(result.verdict).toBe('complete');
    expect(result.errors).toEqual([]);
    expect(result.fileCount).toBe(2);
    expect(result.mutantCount).toBe(4);
    expect(Object.keys(result.report.files)).toEqual([
      'apps/server/src/a.ts',
      'apps/server/src/b.ts',
    ]);
    expect(result.report.thresholds).toEqual({
      high: 80,
      low: 60,
      break: null,
    });
    expect(result.report.sharding).toEqual({
      strategy: 'matrix',
      customMerge: true,
      mergedAt: '2026-12-23T00:00:00.000Z',
      shardCount: 2,
      shards: ['shard-1', 'shard-2'],
    });
    expect(result.summary).toContain('complete');
    expect(result.summary).toContain('Mutants:** 4');
  });

  it('fail-closed: a missing shard report is incomplete, not a regression', () => {
    const root = tempDir();
    writeShardReport(root, 'shard-1', {
      files: { 'apps/server/src/a.ts': { mutants: [mutant('Killed', 1)] } },
    });
    const result = mergeShardReports({ root, shards: 2 });
    expect(result.ok).toBe(false);
    expect(result.verdict).toBe('incomplete');
    expect(result.report).toBeNull();
    expect(result.errors).toEqual([
      expect.stringContaining('missing report for shard-2'),
    ]);
    expect(result.summary).toContain('incomplete');
    expect(result.summary).toContain('Not a regression');
  });

  it('fail-closed: invalid JSON or missing files object is incomplete', () => {
    const root = tempDir();
    const dir = path.join(root, 'reports/mutation/shards/shard-1');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'mutation.json'), '{not json');
    writeShardReport(root, 'shard-2', { notFiles: {} });
    const result = mergeShardReports({ root, shards: 2 });
    expect(result.ok).toBe(false);
    expect(result.verdict).toBe('incomplete');
    expect(result.errors.join(' ')).toContain('invalid JSON for shard-1');
    expect(result.errors.join(' ')).toContain('missing files');
  });

  it('fail-closed: duplicate files across shards are rejected', () => {
    const root = tempDir();
    const shared = {
      'apps/server/src/a.ts': { mutants: [mutant('Killed', 1)] },
    };
    writeShardReport(root, 'shard-1', { files: shared });
    writeShardReport(root, 'shard-2', { files: shared });
    const result = mergeShardReports({ root, shards: 2 });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('duplicate file');
    expect(result.report).toBeNull();
  });
});

describe('CLI', () => {
  it('plan writes a JSON plan and compact github output for fromJSON', () => {
    const dir = tempDir();
    const out = path.join(dir, 'plan.json');
    const githubOutput = path.join(dir, 'github-output.txt');
    const result = runCli([
      'plan',
      '--shards',
      '2',
      '--out',
      out,
      '--github-output',
      githubOutput,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('2 shard(s)');
    const plan = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(plan.shardCount).toBe(2);
    expect(plan.totalFiles).toBe(loadShardFiles(ROOT).length);
    const lines = fs.readFileSync(githubOutput, 'utf8').trim().split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0].startsWith('matrix=')).toBe(true);
    const matrix = JSON.parse(lines[0].slice('matrix='.length));
    expect(matrix.include).toHaveLength(2);
    expect(matrix.include[0]).toEqual({ shard: 1, shardCount: 2 });
    expect(lines[1]).toBe('shards=2');
  });

  it('merge writes the merged report and summary on complete shards', () => {
    const root = tempDir();
    writeShardReport(root, 'shard-1', {
      files: { 'apps/server/src/a.ts': { mutants: [mutant('Killed', 1)] } },
    });
    writeShardReport(root, 'shard-2', {
      files: { 'apps/server/src/b.ts': { mutants: [mutant('Survived', 1)] } },
    });
    const out = path.join(root, 'merged.json');
    const summary = path.join(root, 'summary.md');
    const githubSummary = path.join(root, 'github-summary.md');
    const result = runCli(
      [
        'merge',
        '--shards',
        '2',
        '--shards-dir',
        path.join(root, 'reports/mutation/shards'),
        '--out',
        out,
        '--summary',
        summary,
        '--github-summary',
      ],
      { GITHUB_STEP_SUMMARY: githubSummary }
    );
    expect(result.status).toBe(0);
    const merged = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(Object.keys(merged.files)).toEqual([
      'apps/server/src/a.ts',
      'apps/server/src/b.ts',
    ]);
    expect(fs.readFileSync(summary, 'utf8')).toContain('complete');
    expect(fs.readFileSync(githubSummary, 'utf8')).toContain('complete');
  });

  it('merge incomplete exits 1, removes stale output and reports tool failure', () => {
    const root = tempDir();
    const out = path.join(root, 'merged.json');
    fs.writeFileSync(out, '{"stale":true}\n');
    const summary = path.join(root, 'summary.md');
    const result = runCli([
      'merge',
      '--shards',
      '2',
      '--shards-dir',
      path.join(root, 'reports/mutation/shards'),
      '--out',
      out,
      '--summary',
      summary,
    ]);
    expect(result.status).toBe(1);
    expect(fs.existsSync(out)).toBe(false);
    const text = fs.readFileSync(summary, 'utf8');
    expect(text).toContain('incomplete');
    expect(text).toContain('Not a regression');
  });

  it('returns exit 2 on bad usage and invalid shards', () => {
    expect(runCli(['unknown']).status).toBe(2);
    expect(runCli(['plan', '--shards', '0']).status).toBe(2);
    expect(runCli(['plan', '--unknown', 'x']).status).toBe(2);
    expect(runCli(['run', '--shard', '1']).status).toBe(2);
    expect(runCli(['dry-run', '--unknown', 'x']).status).toBe(2);
    expect(runCli(['merge']).status).toBe(2);
  });
});

describe('verifyMutationSharding', () => {
  const files = [
    '.github/workflows/coverage-mutation-nightly.yml',
    'scripts/ci/mutation-sharding.mjs',
    'docs/ci-cd/mutation-sharding.md',
    'docs/traceability/ci-mutation-sharding.md',
    'docs/ci-cd/ci-cd-pipeline-empresarial.md',
  ];

  function copyLayout() {
    const root = tempDir('mutation-sharding-verify-');
    for (const relative of files) {
      const target = path.join(root, relative);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(path.join(ROOT, relative), target);
    }
    return root;
  }

  it('passes on the real repository', () => {
    const result = verifyMutationSharding();
    expect(result.ok).toBe(true);
    expect(result.failures).toEqual([]);
  });

  it('fails closed when the matrix or merge wiring is tampered', () => {
    const root = copyLayout();
    const workflowPath = path.join(
      root,
      '.github/workflows/coverage-mutation-nightly.yml'
    );
    const original = fs.readFileSync(workflowPath, 'utf8');
    const tampered = original
      .replace(
        'matrix: ${{ fromJSON(needs.shard-plan.outputs.matrix) }}',
        'matrix: { shard: [1] }'
      )
      .replace(
        'node scripts/ci/mutation-sharding.mjs merge',
        'echo skipped-merge'
      );
    fs.writeFileSync(workflowPath, tampered);
    const result = verifyMutationSharding({ root });
    expect(result.ok).toBe(false);
    expect(result.failures).toEqual(
      expect.arrayContaining([
        'matrix job consumes fromJSON matrix',
        'merge job is fail-closed and feeds baseline',
      ])
    );
  });

  it('fails when the pipeline marker or docs are missing', () => {
    const root = copyLayout();
    const pipelinePath = path.join(
      root,
      'docs/ci-cd/ci-cd-pipeline-empresarial.md'
    );
    fs.writeFileSync(
      pipelinePath,
      fs
        .readFileSync(pipelinePath, 'utf8')
        .replace('ci-mutation-sharding [ADVISORY] (exists)', 'missing')
    );
    fs.writeFileSync(path.join(root, 'docs/ci-cd/mutation-sharding.md'), 'x');
    const result = verifyMutationSharding({ root });
    expect(result.ok).toBe(false);
    expect(result.failures).toContain('pipeline marker present');
    expect(result.failures).toContain('doc exists with merge/opt-in semantics');
  });
});
