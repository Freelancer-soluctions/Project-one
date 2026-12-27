import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  API_BASE,
  branchRefUrl,
  collectProtectedBranches,
  createBranchDeleter,
  DEFAULT_INACTIVE_DAYS,
  DEFAULT_MAX_DELETE,
  enableAutoDeleteSetting,
  executeCleanup,
  fetchRepositoryRulesets,
  isReleaseBranch,
  isStale,
  planCleanup,
  rulesetMatchesBranch,
  rulesetsBlockingHeadDeletion,
} from './stale-branch-cleanup.mjs';

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const workflow = readFileSync(
  path.join(REPO_ROOT, '.github/workflows/stale-branch-cleanup.yml'),
  'utf8'
);

const NOW = '2026-12-22T00:00:00.000Z';
const NOW_MS = new Date(NOW).getTime();
const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days) => new Date(NOW_MS - days * DAY_MS).toISOString();

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe('stale-branch-cleanup classification', () => {
  it('uses a 30-day inactivity threshold (strictly older)', () => {
    expect(DEFAULT_INACTIVE_DAYS).toBe(30);
    expect(isStale({ lastCommitAt: daysAgo(31), now: NOW })).toBe(true);
    expect(isStale({ lastCommitAt: daysAgo(30), now: NOW })).toBe(false);
    expect(isStale({ lastCommitAt: daysAgo(29), now: NOW })).toBe(false);
    expect(
      isStale({ lastCommitAt: daysAgo(11), now: NOW, inactiveDays: 10 })
    ).toBe(true);
    expect(() => isStale({ lastCommitAt: 'not-a-date', now: NOW })).toThrow(
      'lastCommitAt inválido'
    );
  });

  it('detects release branches (release/*, releases/*, vX.Y.Z)', () => {
    expect(isReleaseBranch('release/1.2')).toBe(true);
    expect(isReleaseBranch('releases/v2')).toBe(true);
    expect(isReleaseBranch('v1.2.3')).toBe(true);
    expect(isReleaseBranch('v2')).toBe(true);
    expect(isReleaseBranch('feature/release-notes')).toBe(false);
    expect(isReleaseBranch('main')).toBe(false);
    expect(isReleaseBranch('')).toBe(false);
  });

  it('matches ruleset ref_name include/exclude patterns', () => {
    const releaseRuleset = {
      conditions: {
        ref_name: {
          include: ['refs/heads/release/**'],
          exclude: ['refs/heads/release/keep'],
        },
      },
    };
    expect(rulesetMatchesBranch(releaseRuleset, 'release/1.0')).toBe(true);
    expect(rulesetMatchesBranch(releaseRuleset, 'release/keep')).toBe(false);
    expect(rulesetMatchesBranch(releaseRuleset, 'feature/x')).toBe(false);
    const defaultRuleset = {
      conditions: { ref_name: { include: ['~DEFAULT_BRANCH'] } },
    };
    expect(rulesetMatchesBranch(defaultRuleset, 'main', 'main')).toBe(true);
    expect(rulesetMatchesBranch(defaultRuleset, 'feature/x', 'main')).toBe(
      false
    );
    const allRuleset = { conditions: { ref_name: { include: ['~ALL'] } } };
    expect(rulesetMatchesBranch(allRuleset, 'anything', 'main')).toBe(true);
    expect(
      rulesetMatchesBranch({ conditions: { ref_name: { include: [] } } }, 'x')
    ).toBe(false);
  });

  it('collects default, classic-protected and ruleset-protected branches', () => {
    const branches = [
      { name: 'main' },
      { name: 'release/1.0' },
      { name: 'legacy' },
      { name: 'old-name' },
      { name: 'feature/x' },
    ];
    const set = collectProtectedBranches({
      branches,
      defaultBranch: 'main',
      protectedBranches: ['legacy', { name: 'old-name' }],
      rulesets: [
        {
          enforcement: 'active',
          target: 'branch',
          conditions: { ref_name: { include: ['refs/heads/release/**'] } },
        },
        {
          enforcement: 'disabled',
          target: 'branch',
          conditions: { ref_name: { include: ['~ALL'] } },
        },
      ],
    });
    expect(set.has('main')).toBe(true);
    expect(set.has('legacy')).toBe(true);
    expect(set.has('old-name')).toBe(true);
    expect(set.has('release/1.0')).toBe(true);
    expect(set.has('feature/x')).toBe(false);
  });

  it('reports deletion rulesets that can block head branch auto-delete', () => {
    const base = {
      enforcement: 'active',
      target: 'branch',
      rules: [{ type: 'deletion' }],
    };
    expect(
      rulesetsBlockingHeadDeletion({
        defaultBranch: 'main',
        rulesets: [
          {
            ...base,
            name: 'Main Protection',
            conditions: { ref_name: { include: ['~DEFAULT_BRANCH'] } },
          },
        ],
      })
    ).toEqual([]);
    expect(
      rulesetsBlockingHeadDeletion({
        defaultBranch: 'main',
        rulesets: [
          {
            ...base,
            name: 'Exact main',
            conditions: { ref_name: { include: ['refs/heads/main'] } },
          },
        ],
      })
    ).toEqual([]);
    expect(
      rulesetsBlockingHeadDeletion({
        defaultBranch: 'main',
        rulesets: [
          {
            ...base,
            name: 'Release Guard',
            conditions: { ref_name: { include: ['refs/heads/release/**'] } },
          },
          {
            ...base,
            name: 'Everything',
            conditions: { ref_name: { include: ['~ALL'] } },
          },
          {
            ...base,
            name: 'Disabled Guard',
            enforcement: 'disabled',
            conditions: { ref_name: { include: ['~ALL'] } },
          },
          {
            enforcement: 'active',
            target: 'branch',
            name: 'No deletion rule',
            conditions: { ref_name: { include: ['~ALL'] } },
            rules: [{ type: 'non_fast_forward' }],
          },
        ],
      })
    ).toEqual(['Everything', 'Release Guard']);
  });
});

describe('stale-branch-cleanup plan', () => {
  const branches = [
    { name: 'main', lastCommitAt: daysAgo(500) },
    { name: 'keep-protected', lastCommitAt: daysAgo(500) },
    { name: 'release/1.0', lastCommitAt: daysAgo(500) },
    { name: 'feature/with-pr', lastCommitAt: daysAgo(500) },
    { name: 'feature/recent', lastCommitAt: daysAgo(10) },
    { name: 'feature/unknown', lastCommitAt: 'not-a-date' },
    { name: 'feature/old', lastCommitAt: daysAgo(120) },
    { name: 'feature/older', lastCommitAt: daysAgo(200) },
    {
      name: 'ruleset-covered',
      lastCommitAt: daysAgo(500),
    },
  ];

  it('excludes default, protected, release, open PR and recent branches', () => {
    const plan = planCleanup({
      branches,
      defaultBranch: 'main',
      protectedBranches: ['keep-protected'],
      openPrBranches: ['feature/with-pr'],
      rulesets: [
        {
          enforcement: 'active',
          target: 'branch',
          conditions: { ref_name: { include: ['refs/heads/ruleset-*'] } },
        },
      ],
      now: NOW,
    });
    expect(plan.toDelete.map((item) => item.name)).toEqual([
      'feature/older',
      'feature/old',
    ]);
    expect(plan.toDelete[0].ageDays).toBe(200);
    const reasons = Object.fromEntries(
      plan.skipped.map((item) => [item.name, item.reason])
    );
    expect(reasons.main).toBe('default-branch');
    expect(reasons['keep-protected']).toBe('protected');
    expect(reasons['ruleset-covered']).toBe('protected');
    expect(reasons['release/1.0']).toBe('release-branch');
    expect(reasons['feature/with-pr']).toBe('open-pr');
    expect(reasons['feature/recent']).toBe('within-threshold');
    expect(reasons['feature/unknown']).toBe('unknown-age');
  });

  it('enforces the per-run cap and deletes the oldest first', () => {
    const plan = planCleanup({
      branches,
      defaultBranch: 'main',
      protectedBranches: ['keep-protected'],
      openPrBranches: ['feature/with-pr'],
      rulesets: [
        {
          enforcement: 'active',
          target: 'branch',
          conditions: { ref_name: { include: ['refs/heads/ruleset-*'] } },
        },
      ],
      maxDelete: 1,
      now: NOW,
    });
    expect(plan.candidates).toHaveLength(2);
    expect(plan.toDelete.map((item) => item.name)).toEqual(['feature/older']);
    expect(plan.overflow.map((item) => item.name)).toEqual(['feature/old']);
    expect(plan.capped).toBe(true);
    expect(DEFAULT_MAX_DELETE).toBe(10);
  });

  it('accepts epoch seconds and skips duplicate branch names', () => {
    const plan = planCleanup({
      branches: [
        {
          name: 'feature/dup',
          lastCommitAt: Math.floor(NOW_MS / 1000) - 100 * 86400,
        },
        { name: 'feature/dup', lastCommitAt: daysAgo(300) },
      ],
      defaultBranch: 'main',
      now: NOW,
    });
    expect(plan.toDelete.map((item) => item.name)).toEqual(['feature/dup']);
    expect(
      plan.skipped.find((item) => item.reason === 'duplicate-branch')
    ).toBeTruthy();
  });

  it('fails closed on invalid options or branch lists', () => {
    expect(() => planCleanup({ branches: 'nope', now: NOW })).toThrow(
      'branches debe ser un array'
    );
    expect(() =>
      planCleanup({ branches: [], maxDelete: -1, now: NOW })
    ).toThrow('maxDelete inválido');
    expect(() =>
      planCleanup({ branches: [], inactiveDays: 0, now: NOW })
    ).toThrow('inactiveDays inválido');
    expect(() =>
      planCleanup({ branches: [], protectedBranches: 'nope', now: NOW })
    ).toThrow('protectedBranches debe ser un array');
  });
});

describe('stale-branch-cleanup GitHub API client', () => {
  it('builds branch ref URLs and encodes branch segments', () => {
    expect(
      branchRefUrl({ repo: 'acme/project-one', branch: 'feature/foo' })
    ).toBe(`${API_BASE}/repos/acme/project-one/git/refs/heads/feature/foo`);
    expect(
      branchRefUrl({ repo: 'acme/project-one', branch: 'feature/foo#1' })
    ).toBe(`${API_BASE}/repos/acme/project-one/git/refs/heads/feature/foo%231`);
    expect(() => branchRefUrl({ repo: 'nope', branch: 'x' })).toThrow(
      'repo inválido'
    );
    expect(() =>
      branchRefUrl({ repo: 'acme/project-one', branch: '' })
    ).toThrow('rama sin nombre');
  });

  it('sends DELETE with auth headers and accepts 204', async () => {
    const fetchImpl = vi.fn(async () => ({ status: 204 }));
    const deleteBranch = createBranchDeleter({
      token: 'secret-token',
      repo: 'acme/project-one',
      fetchImpl,
    });
    await deleteBranch('feature/old');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(
      `${API_BASE}/repos/acme/project-one/git/refs/heads/feature/old`
    );
    expect(init.method).toBe('DELETE');
    expect(init.headers.Authorization).toBe('Bearer secret-token');
  });

  it('throws on HTTP errors and missing token/branch (fail-closed)', async () => {
    expect(() =>
      createBranchDeleter({ token: '', repo: 'acme/project-one' })
    ).toThrow('GH_TOKEN requerido');
    const fetchImpl = vi.fn(async () => ({ status: 403 }));
    const deleteBranch = createBranchDeleter({
      token: 'secret-token',
      repo: 'acme/project-one',
      fetchImpl,
    });
    await expect(deleteBranch('feature/old')).rejects.toThrow('HTTP 403');
    await expect(deleteBranch({ name: '' })).rejects.toThrow('rama sin nombre');
  });

  it('fetches active rulesets with detail and skips disabled ones', async () => {
    const fetchImpl = vi.fn(async (url) => {
      if (url.includes('/rulesets?')) {
        return jsonResponse([
          { id: 1, enforcement: 'active' },
          { id: 2, enforcement: 'disabled' },
        ]);
      }
      return jsonResponse({ id: 1, name: 'Main', enforcement: 'active' });
    });
    const rulesets = await fetchRepositoryRulesets({
      repo: 'acme/project-one',
      token: 'secret-token',
      fetchImpl,
    });
    expect(rulesets).toHaveLength(1);
    expect(rulesets[0].name).toBe('Main');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(
      fetchImpl.mock.calls.some(([url]) => String(url).endsWith('/rulesets/2'))
    ).toBe(false);
  });
});

describe('stale-branch-cleanup execution', () => {
  const plan = planCleanup({
    branches: [
      { name: 'feature/a', lastCommitAt: daysAgo(200) },
      { name: 'feature/b', lastCommitAt: daysAgo(100) },
    ],
    defaultBranch: 'main',
    now: NOW,
  });

  it('dry-run does not call deleteBranch', async () => {
    const deleteBranch = vi.fn();
    const result = await executeCleanup({
      plan,
      deleteBranch,
      apply: false,
    });
    expect(result.dryRun).toBe(true);
    expect(result.planned).toHaveLength(2);
    expect(deleteBranch).not.toHaveBeenCalled();
  });

  it('apply deletes branches and reports them', async () => {
    const deleteBranch = vi.fn(async () => {});
    const result = await executeCleanup({
      plan,
      deleteBranch,
      apply: true,
    });
    expect(result.dryRun).toBe(false);
    expect(result.failed).toEqual([]);
    expect(result.deleted.map((item) => item.name)).toEqual([
      'feature/a',
      'feature/b',
    ]);
    expect(deleteBranch).toHaveBeenCalledTimes(2);
  });

  it('reports failed deletions without throwing and continues', async () => {
    const deleteBranch = vi.fn(async (branch) => {
      if (branch.name === 'feature/a') throw new Error('HTTP 422');
    });
    const result = await executeCleanup({
      plan,
      deleteBranch,
      apply: true,
    });
    expect(result.failed).toEqual([{ name: 'feature/a', error: 'HTTP 422' }]);
    expect(result.deleted.map((item) => item.name)).toEqual(['feature/b']);
    await expect(executeCleanup({ plan, apply: true })).rejects.toThrow(
      'deleteBranch requerido'
    );
  });
});

describe('stale-branch-cleanup auto-delete setting', () => {
  it('dry-run reports would-enable without PATCH', async () => {
    const fetchImpl = vi.fn(async (url) => {
      if (url.includes('/rulesets?')) return jsonResponse([]);
      return jsonResponse({
        delete_branch_on_merge: false,
        default_branch: 'main',
      });
    });
    const report = await enableAutoDeleteSetting({
      repo: 'acme/project-one',
      token: 'admin-token',
      apply: false,
      fetchImpl,
    });
    expect(report.status).toBe('would-enable');
    expect(report.deleteBranchOnMerge).toBe(false);
    expect(report.blockedByRulesets).toEqual([]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(
      fetchImpl.mock.calls.every(([, init]) => init?.method === 'GET')
    ).toBe(true);
  });

  it('apply PATCHes delete_branch_on_merge=true', async () => {
    const fetchImpl = vi.fn(async (url, init) => {
      if (url.includes('/rulesets?')) return jsonResponse([]);
      if (init?.method === 'PATCH') {
        return jsonResponse({
          delete_branch_on_merge: true,
          default_branch: 'main',
        });
      }
      return jsonResponse({
        delete_branch_on_merge: false,
        default_branch: 'main',
      });
    });
    const report = await enableAutoDeleteSetting({
      repo: 'acme/project-one',
      token: 'admin-token',
      apply: true,
      fetchImpl,
    });
    expect(report.status).toBe('enabled');
    expect(report.deleteBranchOnMerge).toBe(true);
    const patchCall = fetchImpl.mock.calls.find(
      ([, init]) => init?.method === 'PATCH'
    );
    expect(patchCall).toBeTruthy();
    expect(JSON.parse(patchCall[1].body)).toEqual({
      delete_branch_on_merge: true,
    });
  });

  it('does not PATCH when already enabled', async () => {
    const fetchImpl = vi.fn(async (url) => {
      if (url.includes('/rulesets?')) return jsonResponse([]);
      return jsonResponse({
        delete_branch_on_merge: true,
        default_branch: 'main',
      });
    });
    const report = await enableAutoDeleteSetting({
      repo: 'acme/project-one',
      token: 'admin-token',
      apply: true,
      fetchImpl,
    });
    expect(report.status).toBe('already-enabled');
    expect(
      fetchImpl.mock.calls.some(([, init]) => init?.method === 'PATCH')
    ).toBe(false);
  });

  it('reports rulesets that may block head branch deletion', async () => {
    const fetchImpl = vi.fn(async (url) => {
      if (url.includes('/rulesets?')) {
        return jsonResponse([
          { id: 7, enforcement: 'active', target: 'branch' },
        ]);
      }
      if (url.endsWith('/rulesets/7')) {
        return jsonResponse({
          id: 7,
          name: 'Release Guard',
          enforcement: 'active',
          target: 'branch',
          conditions: { ref_name: { include: ['refs/heads/release/**'] } },
          rules: [{ type: 'deletion' }],
        });
      }
      return jsonResponse({
        delete_branch_on_merge: true,
        default_branch: 'main',
      });
    });
    const report = await enableAutoDeleteSetting({
      repo: 'acme/project-one',
      token: 'admin-token',
      fetchImpl,
    });
    expect(report.blockedByRulesets).toEqual(['Release Guard']);
  });

  it('fails closed without admin token or on API errors', async () => {
    await expect(
      enableAutoDeleteSetting({ repo: 'acme/project-one', token: '' })
    ).rejects.toThrow('token admin requerido');
    const fetchImpl = vi.fn(async () => jsonResponse({}, 403));
    await expect(
      enableAutoDeleteSetting({
        repo: 'acme/project-one',
        token: 'admin-token',
        fetchImpl,
      })
    ).rejects.toThrow('HTTP 403');
  });
});

describe('stale-branch-cleanup workflow wiring', () => {
  it('runs weekly with workflow_dispatch and dry-run default', () => {
    expect(workflow).toMatch(/^ {2}schedule:\s*$/m);
    expect(workflow).toMatch(/^\s*-\s*cron:\s*'0 7 \* \* 0'\s*$/m);
    expect(workflow).toMatch(/^ {2}workflow_dispatch:\s*$/m);
    expect(workflow).toContain("default: 'false'");
    expect(workflow).toContain(
      "APPLY: ${{ github.event_name == 'workflow_dispatch' && inputs.apply || 'false' }}"
    );
    expect(workflow).toContain('ARGS+=(--apply)');
    expect(workflow).toContain(
      'Plan and run stale branch cleanup (dry-run by default)'
    );
  });

  it('collects branches and excludes default, protected, release and open PRs', () => {
    expect(workflow).toContain('git for-each-ref');
    expect(workflow).toContain('protected-branches.json');
    expect(workflow).toContain('rulesets.json');
    expect(workflow).toContain('open-prs.json');
    expect(workflow).toContain('--default-branch "$(cat default-branch.txt)"');
    expect(workflow).toContain('--max-delete "${MAX_DELETE}"');
    expect(workflow).toContain("default: '10'");
    expect(workflow).toContain(
      'node scripts/ci/stale-branch-cleanup.mjs "${ARGS[@]}"'
    );
  });

  it('notifies deleted branches with a deduplicated issue and Step Summary', () => {
    expect(workflow).toContain('Publish cleanup summary (Step Summary)');
    expect(workflow).toContain('GITHUB_STEP_SUMMARY');
    expect(workflow).toContain('Notify deleted branches (issue)');
    expect(workflow).toContain('branch-cleanup');
    expect(workflow).toContain(
      "TITLE='[stale-branch-cleanup] Deleted branches'"
    );
    expect(workflow).toContain('gh issue comment');
    expect(workflow).toContain('gh issue create');
  });

  it('wires the manual auto-delete setting job with an admin token', () => {
    expect(workflow).toContain('enable_auto_delete');
    expect(workflow).toContain("inputs.enable_auto_delete == 'true'");
    expect(workflow).toContain('--enable-auto-delete');
    expect(workflow).toContain('RULESET_ADMIN_TOKEN');
    expect(workflow).toContain('IMMUTABLE_RELEASES_TOKEN');
    expect(workflow).toContain('auto-delete-setting-report.json');
  });

  it('has least-privilege permissions and pinned actions', () => {
    expect(workflow).toMatch(/^ {2}contents: read\s*$/m);
    expect(workflow).toMatch(/^ {6}contents: write\b.*$/m);
    expect(workflow).toMatch(/^ {6}issues: write\b.*$/m);
    expect(workflow).toContain('step-security/harden-runner@');
    expect(workflow).toContain(
      'actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09'
    );
    expect(workflow).toContain(
      'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9'
    );
  });

  it('uploads 90-day evidence', () => {
    expect(workflow).toContain('evidence-stale-branch-cleanup-');
    expect(workflow).toContain('cleanup-report.json');
    expect(workflow).toContain('retention-days: 90');
    expect(workflow).toMatch(
      /name: Upload stale branch cleanup evidence\s+if: always\(\)\s+uses: actions\/upload-artifact@/
    );
  });
});
