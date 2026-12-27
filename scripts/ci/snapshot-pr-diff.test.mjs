import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  STICKY_MARKER,
  buildSnapshotDiffMarkdown,
  componentFromSnapshotPath,
  computeFileSnapshotDiff,
  computePrSnapshotChanges,
  diffSnapshotEntries,
  isSnapshotFile,
  listSnapshotChanges,
  parseExternalSnapshots,
  parseInlineSnapshots,
  publishStickyCommentSafely,
  removeStickyComment,
  upsertStickyComment,
} from './snapshot-pr-diff.mjs';

const SNAP_A = `// Vitest Snapshot v1, https://vitest.dev/guide/snapshot.html

exports[\`Button > renders default 1\`] = \`
<button>
  Save
</button>
\`;
`;

const SNAP_B = `// Vitest Snapshot v1, https://vitest.dev/guide/snapshot.html

exports[\`Button > renders default 1\`] = \`
<button
  class="primary"
>
  Save
</button>
\`;

exports[\`Button > renders disabled 1\`] = \`
<button disabled />
\`;
`;

const INLINE_A = `
it('renders', () => {
  expect(el).toMatchInlineSnapshot(\`
    <div>
      A
    </div>
  \`, 'default hint');
});
`;

const INLINE_B = `
it('renders', () => {
  expect(el).toMatchInlineSnapshot(\`
    <div>
      B
    </div>
  \`, 'default hint');
  expect(el2).toMatchInlineSnapshot(\`
    <span />
  \`, 'new hint');
});
`;

describe('snapshot-pr-diff parsing', () => {
  it('parses external .snap entries', () => {
    const entries = parseExternalSnapshots(SNAP_A);
    expect([...entries.keys()]).toEqual(['Button > renders default 1']);
    expect(entries.get('Button > renders default 1')).toContain('<button>');
  });

  it('parses inline snapshots with hints and without hints', () => {
    const entries = parseInlineSnapshots(INLINE_B);
    expect(entries.get('default hint')).toContain('B');
    expect(entries.get('new hint')).toContain('<span />');
    const noHint = parseInlineSnapshots(
      'expect(el).toMatchInlineSnapshot(`<div />`);'
    );
    expect([...noHint.keys()]).toEqual(['inline snapshot #1']);
  });

  it('ignores inline calls without a text baseline (property matchers)', () => {
    const entries = parseInlineSnapshots(
      'expect(el).toMatchInlineSnapshot({ id: expect.any(String) }, "hint");'
    );
    expect(entries.size).toBe(0);
  });

  it('keys unhinted inline snapshots by test title and stays stable when a test is added above', () => {
    const before = `it('first', () => {\n  expect(el).toMatchInlineSnapshot(\`<a />\`);\n});\nit('second', () => {\n  expect(el).toMatchInlineSnapshot(\`<b />\`);\n});`;
    const after = `it('zero', () => {\n  expect(el).toMatchInlineSnapshot(\`<z />\`);\n});\n${before}`;
    expect([...parseInlineSnapshots(before).keys()]).toEqual([
      'first > inline snapshot #1',
      'second > inline snapshot #1',
    ]);
    expect([...parseInlineSnapshots(after).keys()]).toEqual([
      'zero > inline snapshot #1',
      'first > inline snapshot #1',
      'second > inline snapshot #1',
    ]);
  });

  it('matches test files beyond *.ui.test.jsx, including unit test inline snapshots', () => {
    expect(
      isSnapshotFile(
        'apps/client/src/test/serializers/volatileFields.unit.test.jsx'
      )
    ).toBe(true);
    expect(isSnapshotFile('apps/client/src/modules/x/Y.ui.test.jsx.snap')).toBe(
      true
    );
    expect(isSnapshotFile('apps/client/src/modules/x/Y.jsx')).toBe(false);
    expect(
      componentFromSnapshotPath(
        'apps/client/src/test/serializers/volatileFields.unit.test.jsx'
      )
    ).toBe('volatileFields');
  });
});

describe('snapshot-pr-diff classification', () => {
  it('detects added, modified and removed external entries', () => {
    const diff = diffSnapshotEntries(
      parseExternalSnapshots(SNAP_A),
      parseExternalSnapshots(SNAP_B)
    );
    expect(diff.modified.map((e) => e.key)).toEqual([
      'Button > renders default 1',
    ]);
    expect(diff.added.map((e) => e.key)).toEqual([
      'Button > renders disabled 1',
    ]);
    expect(diff.removed).toEqual([]);
  });

  it('detects inline changes by file and derives the component name', () => {
    const change = computeFileSnapshotDiff(
      'apps/client/src/components/ui/button.ui.test.jsx',
      INLINE_A,
      INLINE_B
    );
    expect(change.component).toBe('button');
    expect(change.type).toBe('inline');
    expect(change.modified.map((e) => e.key)).toEqual(['default hint']);
    expect(change.added.map((e) => e.key)).toEqual(['new hint']);
    expect(
      componentFromSnapshotPath('apps/client/src/modules/x/Y.ui.test.jsx.snap')
    ).toBe('Y');
  });

  it('returns no changes when snapshot content is unchanged', () => {
    const change = computeFileSnapshotDiff(
      'apps/client/src/a/Button.ui.test.jsx',
      INLINE_A,
      INLINE_A
    );
    expect(change.added).toEqual([]);
    expect(change.modified).toEqual([]);
    expect(change.removed).toEqual([]);
  });
});

describe('snapshot-pr-diff sticky comment markdown', () => {
  const changes = [
    computeFileSnapshotDiff(
      'apps/client/src/components/ui/button.ui.test.jsx',
      INLINE_A,
      INLINE_B
    ),
  ];

  it('returns null when there are no snapshot changes', () => {
    expect(buildSnapshotDiffMarkdown([], { mergeBase: 'abc123' })).toBeNull();
  });

  it('groups entries by component and includes the sticky marker and summary', () => {
    const markdown = buildSnapshotDiffMarkdown(changes, {
      mergeBase: 'abc123',
    });
    expect(markdown.startsWith(STICKY_MARKER)).toBe(true);
    expect(markdown).toContain('merge-base `abc123`');
    expect(markdown).toContain(
      '**Resumen:** 1 added, 1 modified, 0 removed en 1 componente(s).'
    );
    expect(markdown).toContain('### button');
    expect(markdown).toContain('**Added:** `new hint`');
    expect(markdown).toContain('**Modified:** `default hint`');
  });

  it('does not create duplicate comments on re-run (updates the existing one)', async () => {
    const calls = [];
    const fetchImpl = async (url, init = {}) => {
      calls.push({ url, method: init.method ?? 'GET', body: init.body });
      if (init.method === 'PATCH') {
        return { ok: true, status: 200, json: async () => ({ id: 7 }) };
      }
      if (url.includes('/issues/42/comments')) {
        return {
          ok: true,
          status: 200,
          json: async () => [{ id: 7, body: `${STICKY_MARKER}\nold` }],
        };
      }
      return { ok: true, status: 200, json: async () => ({ id: 99 }) };
    };
    const result = await upsertStickyComment({
      fetchImpl,
      repo: 'owner/repo',
      prNumber: 42,
      token: 't',
      body: 'new body',
    });
    expect(result).toEqual({ action: 'updated', id: 7 });
    expect(
      calls.some((c) => c.method === 'PATCH' && c.url.includes('/comments/7'))
    ).toBe(true);
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('creates a comment when none exists', async () => {
    const calls = [];
    const fetchImpl = async (url, init = {}) => {
      calls.push({ url, method: init.method ?? 'GET' });
      if (init.method === 'POST') {
        return { ok: true, status: 201, json: async () => ({ id: 99 }) };
      }
      return { ok: true, status: 200, json: async () => [] };
    };
    const result = await upsertStickyComment({
      fetchImpl,
      repo: 'owner/repo',
      prNumber: 42,
      token: 't',
      body: 'new body',
    });
    expect(result).toEqual({ action: 'created', id: 99 });
    expect(calls.some((c) => c.method === 'POST')).toBe(true);
  });

  it('does not match a comment that only quotes the marker below the first line', async () => {
    const calls = [];
    const fetchImpl = async (url, init = {}) => {
      calls.push({ url, method: init.method ?? 'GET' });
      if (init.method === 'POST') {
        return { ok: true, status: 201, json: async () => ({ id: 5 }) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => [
          { id: 1, body: `quoted:\n${STICKY_MARKER}` },
          { id: 2, body: 'unrelated comment' },
        ],
      };
    };
    const result = await upsertStickyComment({
      fetchImpl,
      repo: 'owner/repo',
      prNumber: 42,
      token: 't',
      body: `${STICKY_MARKER}\nnew`,
    });
    expect(result).toEqual({ action: 'created', id: 5 });
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('removes the sticky comment when the PR has no snapshot changes left', async () => {
    const calls = [];
    const fetchImpl = async (url, init = {}) => {
      calls.push({ url, method: init.method ?? 'GET' });
      if (init.method === 'DELETE') {
        return { ok: true, status: 204, json: async () => ({}) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => [{ id: 7, body: `${STICKY_MARKER}\nold` }],
      };
    };
    const result = await removeStickyComment({
      fetchImpl,
      repo: 'owner/repo',
      prNumber: 42,
      token: 't',
    });
    expect(result).toEqual({ action: 'removed', id: 7 });
    expect(
      calls.some((c) => c.method === 'DELETE' && c.url.includes('/comments/7'))
    ).toBe(true);
  });

  it('returns none when there is no sticky comment to remove', async () => {
    const fetchImpl = async () => ({
      ok: true,
      status: 200,
      json: async () => [],
    });
    const result = await removeStickyComment({
      fetchImpl,
      repo: 'owner/repo',
      prNumber: 42,
      token: 't',
    });
    expect(result).toEqual({ action: 'none', id: null });
  });

  it('logs a warning and returns null when the comment API fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchImpl = async () => ({
      ok: false,
      status: 403,
      json: async () => ({}),
    });
    const result = await publishStickyCommentSafely({
      fetchImpl,
      repo: 'owner/repo',
      prNumber: 42,
      token: 't',
      body: 'new body',
    });
    expect(result).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('snapshot-pr-diff git integration', () => {
  const dirs = [];
  afterEach(() => {
    for (const dir of dirs.splice(0))
      rmSync(dir, { recursive: true, force: true });
  });
  function git(cwd, args) {
    return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  }

  it('lists and diffs snapshot files against a merge-base commit', () => {
    const root = mkdtempSync(join(tmpdir(), 'snapshot-pr-diff-'));
    dirs.push(root);
    git(root, ['init', '-q']);
    git(root, ['config', 'user.email', 'test@example.com']);
    git(root, ['config', 'user.name', 'Test']);
    const snapRel =
      'apps/client/src/components/ui/__snapshots__/Button.ui.test.jsx.snap';
    mkdirSync(join(root, 'apps/client/src/components/ui/__snapshots__'), {
      recursive: true,
    });
    writeFileSync(join(root, snapRel), SNAP_A);
    const inlineRel =
      'apps/client/src/test/serializers/volatileFields.unit.test.jsx';
    mkdirSync(join(root, 'apps/client/src/test/serializers'), {
      recursive: true,
    });
    writeFileSync(join(root, inlineRel), INLINE_A);
    git(root, ['add', '.']);
    git(root, ['-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'base']);
    const base = git(root, ['rev-parse', 'HEAD']);

    writeFileSync(join(root, snapRel), SNAP_B);
    writeFileSync(join(root, inlineRel), INLINE_B);
    const newRel = 'apps/client/src/components/ui/Card.ui.test.jsx';
    writeFileSync(join(root, newRel), INLINE_A);

    const files = listSnapshotChanges({ root, mergeBase: base });
    expect(files).toEqual([newRel, snapRel, inlineRel].sort());

    const changes = computePrSnapshotChanges({ root, mergeBase: base });
    const byFile = Object.fromEntries(changes.map((c) => [c.file, c]));
    expect(byFile[snapRel].modified.map((e) => e.key)).toEqual([
      'Button > renders default 1',
    ]);
    expect(byFile[inlineRel].component).toBe('volatileFields');
    expect(byFile[inlineRel].modified.map((e) => e.key)).toContain(
      'default hint'
    );
    expect(byFile[newRel].added.map((e) => e.key)).toEqual(['default hint']);
  });
});
