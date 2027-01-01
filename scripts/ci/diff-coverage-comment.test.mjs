import { describe, expect, it, vi } from 'vitest';
import {
  buildDiffCoverageComment,
  buildDiffCoverageFailureComment,
  generateDiffCoverageComment,
  markerFor,
  publishDiffCoverageComment,
} from './diff-coverage-comment.mjs';

function response(body, ok = true, status = 200) {
  return { ok, status, json: async () => body };
}

describe('diff coverage PR comment', () => {
  it('uses distinct markers for client and server comments', () => {
    expect(markerFor('client')).not.toBe(markerFor('server'));
    expect(markerFor('client')).toContain('diff-coverage:client');
    expect(markerFor('server')).toContain('diff-coverage:server');
  });

  it('builds markdown with per-file percentages and the gate verdict', () => {
    const comment = buildDiffCoverageComment({
      workspace: 'client',
      rows: [
        { f: 'apps/client/src/a.js', pct: 90 },
        { f: 'apps/client/src/b.js', pct: 40 },
      ],
      threshold: 80,
      failed: true,
    });

    expect(comment.marker).toBe(markerFor('client'));
    expect(comment.verdict).toBe('FAIL');
    expect(comment.markdown.split('\n')[0]).toBe(markerFor('client'));
    expect(comment.markdown).toContain('apps/client/src/a.js');
    expect(comment.markdown).toContain('90.0%');
    expect(comment.markdown).toContain('40.0%');
    expect(comment.markdown).toContain('**FAIL**');
  });

  it('marks a passing verdict when all changed files meet the threshold', () => {
    const comment = buildDiffCoverageComment({
      workspace: 'server',
      rows: [{ f: 'apps/server/src/a.ts', pct: 80 }],
      threshold: 80,
      failed: false,
    });

    expect(comment.verdict).toBe('PASS');
    expect(comment.markdown).toContain('**PASS**');
  });

  it('posts a failure comment when the coverage summary is missing', () => {
    const comment = generateDiffCoverageComment({
      workspace: 'client',
      summaryPath: '/does/not/exist/coverage-summary.json',
      threshold: 80,
      repoRoot: process.cwd(),
    });

    expect(comment.verdict).toBe('FAIL');
    expect(comment.markdown).toContain('could not be computed');
    expect(comment.markdown).toContain('coverage summary not found');
  });

  it('creates a sticky comment, and updates it on later runs', async () => {
    const calls = [];
    let existing = null;
    const fetchImpl = vi.fn(async (url, options = {}) => {
      calls.push({ url, options });
      if (!options.method || options.method === 'GET') {
        return response(existing ? [existing] : []);
      }
      if (options.method === 'POST') {
        existing = { id: 42, body: JSON.parse(options.body).body };
        return response(existing);
      }
      if (options.method === 'PATCH') {
        existing = { id: 42, body: JSON.parse(options.body).body };
        return response(existing);
      }
      return response({}, false, 500);
    });

    const first = await publishDiffCoverageComment({
      workspace: 'client',
      comments: {
        rows: [{ f: 'apps/client/src/a.js', pct: 90 }],
        threshold: 80,
      },
      token: 'token',
      repo: 'owner/repo',
      prNumber: 7,
      fetchImpl,
    });
    expect(first.posted).toEqual({ action: 'created', id: 42 });

    const second = await publishDiffCoverageComment({
      workspace: 'client',
      comments: {
        rows: [{ f: 'apps/client/src/a.js', pct: 50 }],
        threshold: 80,
      },
      token: 'token',
      repo: 'owner/repo',
      prNumber: 7,
      fetchImpl,
    });
    expect(second.posted).toEqual({ action: 'updated', id: 42 });
    const patchCall = calls.find((call) => call.options.method === 'PATCH');
    expect(JSON.parse(patchCall.options.body).body).toContain('**FAIL**');
    expect(JSON.parse(patchCall.options.body).body.split('\n')[0]).toBe(
      markerFor('client')
    );
  });

  it('does not fail the pipeline when the comment API fails', async () => {
    const fetchImpl = vi.fn(async () => response({}, false, 403));
    const result = await publishDiffCoverageComment({
      workspace: 'server',
      comments: {
        rows: [{ f: 'apps/server/src/a.ts', pct: 90 }],
        threshold: 80,
      },
      token: 'token',
      repo: 'owner/repo',
      prNumber: 7,
      fetchImpl,
    });

    expect(result.posted).toBeNull();
    expect(result.warning).toContain('403');
    expect(result.comment.verdict).toBe('PASS');
  });

  it('builds a clear failure markdown helper', () => {
    const comment = buildDiffCoverageFailureComment({
      workspace: 'server',
      reason: 'git diff failed',
      threshold: 80,
    });
    expect(comment.markdown).toContain('git diff failed');
    expect(comment.markdown.split('\n')[0]).toBe(markerFor('server'));
  });
});
