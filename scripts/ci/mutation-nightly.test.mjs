import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  CRON_UTC,
  detectInvalidation,
  derivePreflight,
  gitChangedFiles,
  isValidSha,
  renderPreflightSummary,
  resolvePreflight,
  verifyMutationNightly,
} from './mutation-nightly.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const SCRIPT = path.join(ROOT, 'scripts/ci/mutation-nightly.mjs');

function tempDir(prefix = 'mutation-nightly-') {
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

const HEAD = 'a'.repeat(40);
const LAST = 'b'.repeat(40);
const WEDNESDAY = '2026-12-23T02:17:00Z';
const SUNDAY = '2026-12-27T02:17:00Z';

describe('derivePreflight skip and force rules', () => {
  it('runs full when no last-run SHA is cached yet', () => {
    expect(
      derivePreflight({ lastRunSha: null, head: HEAD, now: WEDNESDAY })
    ).toMatchObject({
      skip: false,
      forceFull: true,
      reason: 'no-last-run-sha',
      weeklySunday: false,
    });
  });

  it('runs full when the cached SHA is malformed instead of trusting it', () => {
    expect(
      derivePreflight({ lastRunSha: 'not-a-sha', head: HEAD, now: WEDNESDAY })
    ).toMatchObject({
      skip: false,
      forceFull: true,
      reason: 'invalid-last-run-sha',
    });
  });

  it('skips on a non-Sunday when there are no new commits', () => {
    expect(
      derivePreflight({ lastRunSha: HEAD, head: HEAD, now: WEDNESDAY })
    ).toMatchObject({
      skip: true,
      forceFull: false,
      reason: 'no-new-commits',
      weeklySunday: false,
    });
  });

  it('forces a weekly full run on Sunday even without new commits', () => {
    expect(
      derivePreflight({ lastRunSha: HEAD, head: HEAD, now: SUNDAY })
    ).toMatchObject({
      skip: false,
      forceFull: true,
      reason: 'weekly-sunday',
      weeklySunday: true,
    });
  });

  it('manual force runs full even on the same commit', () => {
    expect(
      derivePreflight({
        lastRunSha: HEAD,
        head: HEAD,
        now: WEDNESDAY,
        force: true,
      })
    ).toMatchObject({
      skip: false,
      forceFull: true,
      reason: 'manual-force',
      weeklySunday: false,
    });
  });

  it('runs incrementally when there are new commits without invalidation', () => {
    expect(
      derivePreflight({
        lastRunSha: LAST,
        head: HEAD,
        changedFiles: ['apps/server/src/modules/auth/service.ts'],
        now: WEDNESDAY,
      })
    ).toMatchObject({
      skip: false,
      forceFull: false,
      reason: 'new-commits',
    });
  });

  it('forces full with an invalidation reason when a trigger changes', () => {
    const preflight = derivePreflight({
      lastRunSha: LAST,
      head: HEAD,
      changedFiles: ['package-lock.json', 'README.md'],
      now: WEDNESDAY,
    });
    expect(preflight).toMatchObject({
      skip: false,
      forceFull: true,
      reason: 'invalidation:lockfile',
    });
    expect(preflight.invalidations).toEqual([
      { trigger: 'lockfile', paths: ['package-lock.json'] },
    ]);
  });

  it('forces full when git diff fails instead of assuming incremental', () => {
    expect(
      resolvePreflight({
        lastRunSha: LAST,
        head: HEAD,
        now: WEDNESDAY,
        diffError: 'fatal: bad object',
      })
    ).toMatchObject({
      skip: false,
      forceFull: true,
      reason: 'git-diff-failed: fatal: bad object',
    });
  });
});

describe('invalidation triggers', () => {
  it.each([
    ['package-lock.json', 'lockfile'],
    ['.config/stryker.config.mjs', 'stryker-config'],
    ['apps/server/vitest.mutation.config.ts', 'vitest-config'],
    ['config/vitest/vitest.shared.js', 'vitest-config'],
    ['package.json', 'vitest-version'],
    ['apps/server/package.json', 'vitest-version'],
    ['.github/flaky-quarantine.yml', 'quarantine'],
    ['scripts/ci/quarantine-exclude.mjs', 'quarantine'],
  ])('detects %s as %s', (file, trigger) => {
    expect(detectInvalidation([file])).toEqual([{ trigger, paths: [file] }]);
  });

  it('normalizes Windows separators and ignores unrelated files', () => {
    expect(detectInvalidation(['docs\\CONTEXT.md'])).toEqual([]);
    expect(
      detectInvalidation(['apps\\server\\vitest.mutation.config.ts'])
    ).toEqual([
      {
        trigger: 'vitest-config',
        paths: ['apps/server/vitest.mutation.config.ts'],
      },
    ]);
  });

  it('reports multiple triggers in stable order', () => {
    const result = detectInvalidation([
      '.github/flaky-quarantine.yml',
      'package-lock.json',
      '.config/stryker.config.mjs',
    ]);
    expect(result.map((entry) => entry.trigger)).toEqual([
      'lockfile',
      'stryker-config',
      'quarantine',
    ]);
  });
});

describe('helpers and summary', () => {
  it('validates SHAs', () => {
    expect(isValidSha('abcdef1')).toBe(true);
    expect(isValidSha('a'.repeat(40))).toBe(true);
    expect(isValidSha('xyz')).toBe(false);
    expect(isValidSha('')).toBe(false);
  });

  it('renders the preflight summary including the skip heartbeat note', () => {
    const preflight = derivePreflight({
      lastRunSha: HEAD,
      head: HEAD,
      now: WEDNESDAY,
    });
    const summary = renderPreflightSummary({
      preflight,
      lastRunSha: HEAD,
      head: HEAD,
    });
    expect(summary).toContain('skip — no-new-commits');
    expect(summary).toContain('dead-man-ping');
    expect(summary).toContain('dead-man switch');
  });

  it('reads git diff names between last SHA and HEAD', () => {
    const root = tempDir();
    execFileSync('git', ['init', '-q'], { cwd: root });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], {
      cwd: root,
    });
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: root });
    fs.writeFileSync(path.join(root, 'a.txt'), 'one\n');
    execFileSync('git', ['add', '.'], { cwd: root });
    execFileSync(
      'git',
      ['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'one'],
      {
        cwd: root,
      }
    );
    const first = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
    }).trim();
    fs.writeFileSync(path.join(root, 'package-lock.json'), '{}\n');
    execFileSync('git', ['add', '.'], { cwd: root });
    execFileSync(
      'git',
      ['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'two'],
      {
        cwd: root,
      }
    );
    const second = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
    }).trim();
    expect(gitChangedFiles({ root, lastSha: first, head: second })).toEqual([
      'package-lock.json',
    ]);
    expect(CRON_UTC).toBe('17 2 * * *');
  });
});

describe('CLI plan', () => {
  it('skips on no new commits and emits github outputs + summary', () => {
    const dir = tempDir();
    const lastRun = path.join(dir, 'last-run-sha');
    const out = path.join(dir, 'preflight.json');
    const githubOutput = path.join(dir, 'github-output.txt');
    const summary = path.join(dir, 'summary.md');
    const head = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: ROOT,
      encoding: 'utf8',
    }).trim();
    fs.writeFileSync(lastRun, `${head}\n`);
    const result = runCli(
      [
        'plan',
        '--last-run-file',
        lastRun,
        '--head',
        head,
        '--now',
        WEDNESDAY,
        '--out',
        out,
        '--github-output',
        githubOutput,
        '--github-summary',
      ],
      { GITHUB_STEP_SUMMARY: summary }
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('skip — no-new-commits');
    const preflight = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(preflight).toMatchObject({
      skip: true,
      forceFull: false,
      reason: 'no-new-commits',
    });
    const lines = fs.readFileSync(githubOutput, 'utf8').trim().split('\n');
    expect(lines).toContain('skip=true');
    expect(lines).toContain('force_full=false');
    expect(fs.readFileSync(summary, 'utf8')).toContain('dead-man switch');
  });

  it('runs full when workflow_dispatch force is true', () => {
    const dir = tempDir();
    const lastRun = path.join(dir, 'last-run-sha');
    const out = path.join(dir, 'preflight.json');
    const head = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: ROOT,
      encoding: 'utf8',
    }).trim();
    fs.writeFileSync(lastRun, `${head}\n`);
    const result = runCli([
      'plan',
      '--last-run-file',
      lastRun,
      '--head',
      head,
      '--force',
      'true',
      '--now',
      WEDNESDAY,
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(JSON.parse(fs.readFileSync(out, 'utf8'))).toMatchObject({
      skip: false,
      forceFull: true,
      reason: 'manual-force',
    });
  });
});

describe('verifyMutationNightly', () => {
  const files = [
    '.github/workflows/coverage-mutation-nightly.yml',
    '.config/stryker.config.mjs',
    'apps/server/vitest.mutation.config.ts',
    'scripts/ci/mutation-baseline.mjs',
    'scripts/ci/mutation-sharding.mjs',
    'scripts/ci/mutation-nightly.mjs',
    'scripts/ci/quarantine-exclude.mjs',
    'docs/ci-cd/mutation-testing.md',
    'docs/traceability/ci-mutation-testing.md',
    'docs/ci-cd/ci-cd-pipeline-empresarial.md',
  ];

  function copyLayout() {
    const root = tempDir('mutation-nightly-verify-');
    for (const relative of files) {
      const target = path.join(root, relative);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(path.join(ROOT, relative), target);
    }
    return root;
  }

  it('passes on the real repository', () => {
    const result = verifyMutationNightly();
    expect(result.ok).toBe(true);
    expect(result.failures).toEqual([]);
  });

  it('fails closed when cron or dead-man needs are tampered', () => {
    const root = copyLayout();
    const workflowPath = path.join(
      root,
      '.github/workflows/coverage-mutation-nightly.yml'
    );
    const original = fs.readFileSync(workflowPath, 'utf8');
    fs.writeFileSync(
      workflowPath,
      original
        .replace("cron: '17 2 * * *'", "cron: '15 3 * * *'")
        .replace(
          /(dead-man-ping:\s*\n\s*needs:)\s*\[[\s\S]*?\]/,
          '$1 [shard-plan]'
        )
    );
    const result = verifyMutationNightly({ root });
    expect(result.ok).toBe(false);
    expect(result.failures).toEqual(
      expect.arrayContaining([
        'cron fixed to 02:17 UTC (non-round, no 03:15)',
        'dead-man heartbeat needs all jobs and pings also on skip',
      ])
    );
  });

  it('fails when docs or traceability are missing', () => {
    const root = copyLayout();
    fs.writeFileSync(path.join(root, 'docs/ci-cd/mutation-testing.md'), 'x');
    fs.writeFileSync(
      path.join(root, 'docs/traceability/ci-mutation-testing.md'),
      'x'
    );
    const result = verifyMutationNightly({ root });
    expect(result.ok).toBe(false);
    expect(result.failures).toEqual(
      expect.arrayContaining([
        'doc exists with pending pilot/staging validation',
        'traceability exists',
      ])
    );
  });
});
