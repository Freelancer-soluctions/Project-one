import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_INCREMENTAL_FILE,
  DEFAULT_MAX_SURVIVORS,
  DEFAULT_PR_CONFIG,
  DEFAULT_REPORT_FILE,
  buildPlan,
  buildPrComment,
  buildStrykerArgs,
  evaluatePrMutation,
  extractPrDiff,
  loadMutableFiles,
  mergeLineRanges,
  parseUnifiedDiff,
  planDiffMutation,
  renderPrSummary,
  runStryker,
  verifyMutationPrDiff,
} from './mutation-pr-diff.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const SCRIPT = path.join(ROOT, 'scripts/ci/mutation-pr-diff.mjs');

function tempDir(prefix = 'mutation-pr-') {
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

function mutant(status, id, line = 10) {
  return {
    id,
    mutatorName: 'ConditionalExpression',
    status,
    location: {
      start: { line, column: 4 },
      end: { line, column: 10 },
    },
  };
}

function reportWithSurvivors(count) {
  const mutants = [];
  for (let index = 0; index < count; index++) {
    mutants.push(mutant('Survived', index, index + 1));
  }
  mutants.push(mutant('Killed', count + 1, 100));
  return {
    files: {
      'apps/server/src/modules/auth/service.ts': { mutants },
    },
  };
}

describe('parseUnifiedDiff', () => {
  it('extracts multi-hunk ranges from the new side', () => {
    const diff = [
      'diff --git a/apps/server/src/modules/auth/service.ts b/apps/server/src/modules/auth/service.ts',
      '--- a/apps/server/src/modules/auth/service.ts',
      '+++ b/apps/server/src/modules/auth/service.ts',
      '@@ -10,1 +10,2 @@',
      '-const a = 1;',
      '+const a = 2;',
      '+const b = 3;',
      '@@ -40,0 +42,3 @@',
      '+const c = 1;',
      '+const d = 2;',
      '+const e = 3;',
      '',
    ].join('\n');

    expect(parseUnifiedDiff(diff)).toEqual([
      {
        file: 'apps/server/src/modules/auth/service.ts',
        ranges: [
          { start: 10, end: 11 },
          { start: 42, end: 44 },
        ],
      },
    ]);
  });

  it('handles new files and ignores deleted files', () => {
    const diff = [
      'diff --git a/apps/server/src/new.ts b/apps/server/src/new.ts',
      '--- /dev/null',
      '+++ b/apps/server/src/new.ts',
      '@@ -0,0 +1,3 @@',
      '+line1',
      '+line2',
      '+line3',
      'diff --git a/apps/server/src/old.ts b/apps/server/src/old.ts',
      '--- a/apps/server/src/old.ts',
      '+++ /dev/null',
      '@@ -1,3 +0,0 @@',
      '-line1',
      '-line2',
      '-line3',
      '',
    ].join('\n');

    expect(parseUnifiedDiff(diff)).toEqual([
      {
        file: 'apps/server/src/new.ts',
        ranges: [{ start: 1, end: 3 }],
      },
    ]);
  });

  it('does not treat a +++ content line inside a hunk as a file header', () => {
    const diff = [
      'diff --git a/apps/server/src/a.ts b/apps/server/src/a.ts',
      '--- a/apps/server/src/a.ts',
      '+++ b/apps/server/src/a.ts',
      '@@ -1,1 +1,2 @@',
      ' original',
      '+++ b/not-a-file.ts',
      '',
    ].join('\n');

    expect(parseUnifiedDiff(diff)).toEqual([
      {
        file: 'apps/server/src/a.ts',
        ranges: [{ start: 1, end: 2 }],
      },
    ]);
  });

  it('merges adjacent hunks and leaves a gap between distant hunks', () => {
    expect(
      mergeLineRanges([
        { start: 1, end: 2 },
        { start: 3, end: 4 },
        { start: 20, end: 21 },
        { start: 18, end: 19 },
        { start: 20, end: 22 },
      ])
    ).toEqual([
      { start: 1, end: 4 },
      { start: 18, end: 22 },
    ]);
  });

  it('returns no entries when there are no changed new-side lines', () => {
    expect(parseUnifiedDiff('')).toEqual([]);
    expect(
      parseUnifiedDiff(
        ['+++ b/apps/server/src/a.ts', '@@ -1,0 +2,0 @@', ''].join('\n')
      )
    ).toEqual([]);
  });
});

describe('loadMutableFiles', () => {
  it('loads only server critical paths prefixed with apps/server', () => {
    const files = loadMutableFiles(ROOT);
    expect(files.has('apps/server/src/modules/auth/service.ts')).toBe(true);
    expect(files.has('apps/client/src/App.jsx')).toBe(false);
    for (const file of files) {
      expect(file.startsWith('apps/server/src/')).toBe(true);
    }
  });

  it('fails closed when the inventory is missing or has no server files', () => {
    const root = tempDir();
    expect(() => loadMutableFiles(root)).toThrow(
      /cannot read mutable inventory/
    );
    fs.writeFileSync(
      path.join(root, '.coverage-critical-paths.json'),
      JSON.stringify({ paths: [{ workspace: 'client', path: 'src/App.jsx' }] })
    );
    expect(() => loadMutableFiles(root)).toThrow(/no mutable server files/);
  });
});

describe('planDiffMutation', () => {
  const mutable = new Set([
    'apps/server/src/modules/auth/service.ts',
    'apps/server/src/modules/stock/service.ts',
  ]);

  it('keeps only mutable existing files and builds file:lines patterns', () => {
    const diff = [
      'diff --git a/docs/readme.md b/docs/readme.md',
      '--- a/docs/readme.md',
      '+++ b/docs/readme.md',
      '@@ -1 +1 @@',
      '-old',
      '+new',
      'diff --git a/apps/client/src/App.jsx b/apps/client/src/App.jsx',
      '--- a/apps/client/src/App.jsx',
      '+++ b/apps/client/src/App.jsx',
      '@@ -1 +1 @@',
      '-old',
      '+new',
      'diff --git a/apps/server/src/modules/auth/service.ts b/apps/server/src/modules/auth/service.ts',
      '--- a/apps/server/src/modules/auth/service.ts',
      '+++ b/apps/server/src/modules/auth/service.ts',
      '@@ -10,1 +10,2 @@',
      '-old',
      '+new1',
      '+new2',
      '@@ -30,0 +35,1 @@',
      '+new3',
      'diff --git a/apps/server/src/modules/stock/service.test.ts b/apps/server/src/modules/stock/service.test.ts',
      '--- a/apps/server/src/modules/stock/service.test.ts',
      '+++ b/apps/server/src/modules/stock/service.test.ts',
      '@@ -1 +1 @@',
      '-old',
      '+new',
      '',
    ].join('\n');

    const plan = planDiffMutation({
      diffText: diff,
      mutableFiles: mutable,
      fileExists: () => true,
    });
    expect(plan.empty).toBe(false);
    expect(plan.files).toEqual([
      {
        file: 'apps/server/src/modules/auth/service.ts',
        ranges: [
          { start: 10, end: 11 },
          { start: 35, end: 35 },
        ],
      },
    ]);
    expect(plan.mutate).toEqual([
      'apps/server/src/modules/auth/service.ts:10-11',
      'apps/server/src/modules/auth/service.ts:35-35',
    ]);
    expect(plan.changedFiles).toContain('docs/readme.md');
  });

  it('skips deleted files and returns an empty mutable set for docs/client-only diffs', () => {
    const docsDiff = [
      'diff --git a/docs/readme.md b/docs/readme.md',
      '--- a/docs/readme.md',
      '+++ b/docs/readme.md',
      '@@ -1 +1 @@',
      '-old',
      '+new',
      '',
    ].join('\n');
    expect(
      planDiffMutation({ diffText: docsDiff, mutableFiles: mutable }).empty
    ).toBe(true);

    const deletedDiff = [
      'diff --git a/apps/server/src/modules/auth/service.ts b/apps/server/src/modules/auth/service.ts',
      '--- a/apps/server/src/modules/auth/service.ts',
      '+++ b/apps/server/src/modules/auth/service.ts',
      '@@ -1,1 +1,2 @@',
      '-old',
      '+new1',
      '+new2',
      '',
    ].join('\n');
    const plan = planDiffMutation({
      diffText: deletedDiff,
      mutableFiles: mutable,
      fileExists: () => false,
    });
    expect(plan.empty).toBe(true);
    expect(plan.mutate).toEqual([]);
  });
});

describe('extractPrDiff', () => {
  it('uses merge-base and then diffs the range against server sources', () => {
    const calls = [];
    const exec = vi.fn((command, args, options) => {
      calls.push({ command, args, options });
      if (args[0] === 'merge-base') return 'a'.repeat(40);
      return 'diff --git a/apps/server/src/x.ts b/apps/server/src/x.ts\n';
    });
    const result = extractPrDiff({
      baseRef: 'origin/main',
      headRef: 'HEAD',
      exec,
    });

    expect(result.mergeBase).toBe('a'.repeat(40));
    expect(result.diffText).toContain('apps/server/src/x.ts');
    expect(calls[0].args).toEqual(['merge-base', 'origin/main', 'HEAD']);
    expect(calls[1].args).toContain('--unified=0');
    expect(calls[1].args).toContain('--no-ext-diff');
    expect(calls[1].args.slice(-2)).toEqual(['--', 'apps/server']);
  });

  it('fails closed when merge-base fails or returns a bad SHA', () => {
    const failing = () => {
      throw new Error('fatal: Not a valid object name');
    };
    expect(() =>
      extractPrDiff({ baseRef: 'origin/main', headRef: 'HEAD', exec: failing })
    ).toThrow(/fetch-depth: 0/);
    expect(() =>
      extractPrDiff({
        baseRef: 'origin/main',
        headRef: 'HEAD',
        exec: () => 'not-a-sha',
      })
    ).toThrow(/invalid SHA/);
  });
});

describe('buildPlan with a diff file', () => {
  it('builds a JSON-serializable plan with isolated paths', () => {
    const dir = tempDir();
    const diffPath = path.join(dir, 'pr.diff');
    fs.writeFileSync(
      diffPath,
      [
        'diff --git a/apps/server/src/modules/auth/service.ts b/apps/server/src/modules/auth/service.ts',
        '--- a/apps/server/src/modules/auth/service.ts',
        '+++ b/apps/server/src/modules/auth/service.ts',
        '@@ -10,0 +10,2 @@',
        '+a',
        '+b',
        '',
      ].join('\n')
    );
    const plan = buildPlan({ diffFile: diffPath });
    expect(plan.empty).toBe(false);
    expect(plan.mergeBase).toBeNull();
    expect(plan.mutate).toEqual([
      'apps/server/src/modules/auth/service.ts:10-11',
    ]);
    expect(plan.incrementalFile).toBe(DEFAULT_INCREMENTAL_FILE);
    expect(plan.reportFile).toBe(DEFAULT_REPORT_FILE);
    expect(plan.incrementalFile).not.toContain('reports/stryker-incremental');
  });
});

describe('buildStrykerArgs and runStryker', () => {
  const plan = {
    empty: false,
    mutate: [
      'apps/server/src/modules/auth/service.ts:10-11',
      'apps/server/src/modules/auth/service.ts:35-35',
    ],
    incrementalFile: DEFAULT_INCREMENTAL_FILE,
    reportFile: DEFAULT_REPORT_FILE,
  };

  it('passes --incremental --force and comma-joined --mutate ranges', () => {
    expect(buildStrykerArgs(plan)).toEqual([
      'run',
      DEFAULT_PR_CONFIG,
      '--incremental',
      '--incrementalFile',
      DEFAULT_INCREMENTAL_FILE,
      '--force',
      '--mutate',
      'apps/server/src/modules/auth/service.ts:10-11,apps/server/src/modules/auth/service.ts:35-35',
    ]);
  });

  it('rejects empty plans and mutate patterns containing commas', () => {
    expect(() => buildStrykerArgs({ mutate: [] })).toThrow(/no mutate ranges/);
    expect(() =>
      buildStrykerArgs({ mutate: ['apps/server/src/a.ts:1-2,b.ts:1-2'] })
    ).toThrow(/invalid mutate pattern/);
  });

  it('skips gracefully when the mutate set is empty', () => {
    const spawn = vi.fn();
    const result = runStryker({ plan: { empty: true, mutate: [] }, spawn });
    expect(result).toEqual({ skipped: true, status: 0, args: [] });
    expect(spawn).not.toHaveBeenCalled();
  });

  it('spawns node with the Stryker binary and plan args', () => {
    const root = tempDir();
    const spawn = vi.fn(() => ({ status: 0 }));
    const result = runStryker({
      plan,
      root,
      spawn,
      nodePath: 'node',
      strykerBin: '/fake/stryker.js',
    });
    expect(result.skipped).toBe(false);
    expect(result.status).toBe(0);
    expect(spawn).toHaveBeenCalledWith(
      'node',
      [
        '/fake/stryker.js',
        'run',
        DEFAULT_PR_CONFIG,
        '--incremental',
        '--incrementalFile',
        DEFAULT_INCREMENTAL_FILE,
        '--force',
        '--mutate',
        plan.mutate.join(','),
      ],
      expect.objectContaining({ cwd: root, stdio: 'inherit' })
    );
    expect(
      fs.existsSync(
        path.join(root, 'reports/mutation-pr/stryker-incremental.json')
      )
    ).toBe(false);
    expect(fs.existsSync(path.join(root, 'reports/mutation-pr'))).toBe(true);
  });
});

describe('evaluatePrMutation and renderPrSummary', () => {
  it('skips gracefully when the plan is empty', () => {
    const plan = { empty: true, mutate: [], ranges: [], files: [] };
    const evaluation = evaluatePrMutation({ plan });
    expect(evaluation.verdict).toBe('skipped');
    expect(evaluation.empty).toBe(true);
    const summary = renderPrSummary({ plan });
    expect(summary).toContain('skipped');
    expect(summary).toContain('Skipped without error');
    expect(summary).toContain('never a merge gate');
  });

  it('reports tool-failure as advisory when the plan or report is missing', () => {
    expect(evaluatePrMutation({}).verdict).toBe('tool-failure');
    expect(
      evaluatePrMutation({
        plan: { empty: false, mutate: ['a'] },
        report: null,
      }).verdict
    ).toBe('tool-failure');
    const summary = renderPrSummary({
      plan: { empty: false, mutate: ['a'] },
      reportError:
        'Stryker report missing at reports/mutation-pr/mutation.json',
    });
    expect(summary).toContain('tool-failure');
    expect(summary).toContain('does not block merge');
  });

  it('caps survivors at max N in the summary and comment', () => {
    const plan = {
      empty: false,
      mutate: ['apps/server/src/modules/auth/service.ts:1-5'],
      ranges: [
        { file: 'apps/server/src/modules/auth/service.ts', start: 1, end: 5 },
      ],
      files: [{ file: 'apps/server/src/modules/auth/service.ts', ranges: [] }],
      incrementalFile: DEFAULT_INCREMENTAL_FILE,
    };
    const evaluation = evaluatePrMutation({
      plan,
      report: reportWithSurvivors(12),
      maxSurvivors: 5,
    });
    expect(evaluation.verdict).toBe('advisory');
    expect(evaluation.score).toBe(7.69);
    expect(evaluation.survivorTotal).toBe(12);
    expect(evaluation.reportedSurvivors).toHaveLength(5);

    const summary = renderPrSummary({
      plan,
      report: reportWithSurvivors(12),
      maxSurvivors: 5,
    });
    expect(summary).toContain('showing 5 of 12; cap 5');
    expect(summary).toContain('7 more survivor(s) not shown (cap 5)');
    expect(summary).toContain('never a merge gate');
    expect(
      summary.match(/\| apps\/server\/src\/modules\/auth\/service\.ts \|/g)
    ).toHaveLength(5);

    const comment = buildPrComment({
      plan,
      report: reportWithSurvivors(12),
      maxSurvivors: 5,
    });
    expect(comment.startsWith('<!-- ci-mutation-pr-diff -->')).toBe(true);
    expect(
      comment.match(/\| apps\/server\/src\/modules\/auth\/service\.ts \|/g)
    ).toHaveLength(5);
  });

  it('handles zero survivors, zero cap and reports without evaluated mutants', () => {
    const plan = { empty: false, mutate: ['a'] };
    const noSurvivors = {
      files: { 'apps/server/src/a.ts': { mutants: [mutant('Killed', 1)] } },
    };
    const summary = renderPrSummary({
      plan,
      report: noSurvivors,
      maxSurvivors: 0,
    });
    expect(summary).toContain('0 total, 0 shown (cap 0)');
    expect(summary).not.toContain('Surviving mutants');
    expect(
      renderPrSummary({ plan, report: { files: {} }, maxSurvivors: 0 })
    ).toContain('no-mutants');
    expect(
      renderPrSummary({ plan, report: reportWithSurvivors(2), maxSurvivors: 0 })
    ).not.toContain('| File | Location | Mutator | Status |');
  });

  it('rejects a negative max survivors', () => {
    expect(() => evaluatePrMutation({ maxSurvivors: -1 })).toThrow(
      /non-negative integer/
    );
    expect(DEFAULT_MAX_SURVIVORS).toBe(10);
  });
});

describe('CLI', () => {
  it('plan writes a JSON plan and github output, report handles empty gracefully', () => {
    const dir = tempDir();
    const diffPath = path.join(dir, 'pr.diff');
    fs.writeFileSync(
      diffPath,
      [
        'diff --git a/docs/readme.md b/docs/readme.md',
        '--- a/docs/readme.md',
        '+++ b/docs/readme.md',
        '@@ -1 +1 @@',
        '-old',
        '+new',
        '',
      ].join('\n')
    );
    const out = path.join(dir, 'plan.json');
    const githubOutput = path.join(dir, 'github-output.txt');
    const result = runCli([
      'plan',
      '--diff-file',
      diffPath,
      '--out',
      out,
      '--github-output',
      githubOutput,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('empty=true');
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).empty).toBe(true);
    expect(fs.readFileSync(githubOutput, 'utf8')).toBe(
      'empty=true\nmutate-count=0\n'
    );

    const summary = path.join(dir, 'summary.md');
    const comment = path.join(dir, 'comment.md');
    const report = runCli([
      'report',
      '--plan',
      out,
      '--report',
      path.join(dir, 'mutation.json'),
      '--summary',
      summary,
      '--comment',
      comment,
      '--result',
      path.join(dir, 'result.json'),
    ]);
    expect(report.status).toBe(0);
    expect(fs.readFileSync(summary, 'utf8')).toContain('skipped');
    expect(fs.readFileSync(comment, 'utf8')).toContain(
      '<!-- ci-mutation-pr-diff -->'
    );
  });

  it('run skips when the plan is empty and exits 0', () => {
    const dir = tempDir();
    const planPath = path.join(dir, 'plan.json');
    fs.writeFileSync(planPath, JSON.stringify({ empty: true, mutate: [] }));
    const result = runCli(['run', '--plan', planPath]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('skipped gracefully');
  });

  it('report caps survivors and exits 0 even when the report is missing', () => {
    const dir = tempDir();
    const planPath = path.join(dir, 'plan.json');
    const reportPath = path.join(dir, 'mutation.json');
    fs.writeFileSync(
      planPath,
      JSON.stringify({
        empty: false,
        mutate: ['apps/server/src/modules/auth/service.ts:1-2'],
        ranges: [
          { file: 'apps/server/src/modules/auth/service.ts', start: 1, end: 2 },
        ],
        files: [
          {
            file: 'apps/server/src/modules/auth/service.ts',
            ranges: [{ start: 1, end: 2 }],
          },
        ],
        incrementalFile: DEFAULT_INCREMENTAL_FILE,
      })
    );
    fs.writeFileSync(reportPath, JSON.stringify(reportWithSurvivors(4)));
    const summaryPath = path.join(dir, 'summary.md');
    const commentPath = path.join(dir, 'comment.md');
    const result = runCli([
      'report',
      '--plan',
      planPath,
      '--report',
      reportPath,
      '--summary',
      summaryPath,
      '--comment',
      commentPath,
      '--max-survivors',
      '2',
    ]);
    expect(result.status).toBe(0);
    const summary = fs.readFileSync(summaryPath, 'utf8');
    expect(summary).toContain('showing 2 of 4; cap 2');
    expect(summary).toContain('2 more survivor(s) not shown (cap 2)');

    const missing = runCli([
      'report',
      '--plan',
      planPath,
      '--report',
      path.join(dir, 'missing.json'),
      '--summary',
      path.join(dir, 'missing-summary.md'),
      '--comment',
      path.join(dir, 'missing-comment.md'),
    ]);
    expect(missing.status).toBe(0);
    expect(
      fs.readFileSync(path.join(dir, 'missing-summary.md'), 'utf8')
    ).toContain('tool-failure');
  });

  it('returns exit 2 on bad usage and invalid --max-survivors', () => {
    expect(runCli(['unknown']).status).toBe(2);
    expect(runCli(['report', '--max-survivors', '-1']).status).toBe(2);
    expect(runCli(['plan', '--unknown', 'x']).status).toBe(2);
  });
});

describe('verifyMutationPrDiff', () => {
  const files = [
    '.github/workflows/mutation-pr.yml',
    'scripts/ci/mutation-pr-diff.mjs',
    '.config/stryker.pr.config.mjs',
    'docs/ci-cd/mutation-pr-diff.md',
    'docs/traceability/ci-mutation-pr-diff.md',
    'docs/ci-cd/ci-cd-pipeline-empresarial.md',
    '.github/zizmor.yml',
  ];

  function copyLayout() {
    const root = tempDir('mutation-pr-verify-');
    for (const relative of files) {
      const target = path.join(root, relative);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(path.join(ROOT, relative), target);
    }
    return root;
  }

  it('passes on the real repository', () => {
    const result = verifyMutationPrDiff();
    expect(result.ok).toBe(true);
    expect(result.failures).toEqual([]);
  });

  it('fails closed when the workflow loses permissions, cache isolation or fetch-depth', () => {
    const root = copyLayout();
    const workflowPath = path.join(root, '.github/workflows/mutation-pr.yml');
    const original = fs.readFileSync(workflowPath, 'utf8');
    const tampered = original
      .replace('pull-requests: write', 'pull-requests: read')
      .replaceAll('mutation-pr-incremental-', 'stryker-incremental-')
      .replace('fetch-depth: 0', 'fetch-depth: 1');
    fs.writeFileSync(workflowPath, tampered);
    const result = verifyMutationPrDiff({ root });
    expect(result.ok).toBe(false);
    expect(result.failures).toEqual(
      expect.arrayContaining([
        'pull-requests: write and contents: read permissions',
        'checkout fetch-depth 0 for merge-base',
        'incremental cache isolated from nightly',
      ])
    );
  });

  it('fails when the pipeline marker or docs are tampered', () => {
    const root = copyLayout();
    const pipelinePath = path.join(
      root,
      'docs/ci-cd/ci-cd-pipeline-empresarial.md'
    );
    fs.writeFileSync(
      pipelinePath,
      fs
        .readFileSync(pipelinePath, 'utf8')
        .replace(
          'ci-mutation-pr-diff [ADVISORY] (exists)',
          'ci-mutation-pr-diff [ADVISORY] (new)'
        )
    );
    const docPath = path.join(root, 'docs/ci-cd/mutation-pr-diff.md');
    fs.writeFileSync(docPath, 'tampered');
    const result = verifyMutationPrDiff({ root });
    expect(result.ok).toBe(false);
    expect(result.failures).toContain('pipeline marker present');
    expect(result.failures).toContain('doc exists with provider/cap semantics');
  });

  it('fails when the PR Stryker config does not isolate reports', () => {
    const root = copyLayout();
    fs.writeFileSync(
      path.join(root, '.config/stryker.pr.config.mjs'),
      'export default {};\n'
    );
    const result = verifyMutationPrDiff({ root });
    expect(result.failures).toContain(
      'PR Stryker config isolates report and incremental paths'
    );
  });
});
