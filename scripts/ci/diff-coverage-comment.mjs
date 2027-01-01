#!/usr/bin/env node
/**
 * Sticky PR comment for the diff-coverage verdict (change
 * `ci-coverage-enforcement-improvements`).
 *
 * Reuses the diff-coverage computation and the sticky-comment pattern from
 * `snapshot-pr-diff.mjs`. Each workspace has its own HTML marker, so the
 * client and server jobs update their own comment instead of overwriting each
 * other.
 *
 * Usage:
 *   node scripts/ci/diff-coverage-comment.mjs <client|server> <summaryPath>
 *     [--threshold 80] [--post-comment] [--repo-root <dir>]
 *   (with --post-comment: GITHUB_TOKEN, GITHUB_REPOSITORY, PR_NUMBER)
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { computeDiffCoverage } from './diff-coverage.mjs';
import { upsertStickyComment } from './snapshot-pr-diff.mjs';

export const DIFF_COVERAGE_MARKERS = {
  client: '<!-- diff-coverage:client:v1 -->',
  server: '<!-- diff-coverage:server:v1 -->',
};

export function markerFor(workspace) {
  return (
    DIFF_COVERAGE_MARKERS[workspace] ??
    `<!-- diff-coverage:${String(workspace).replace(/[^a-z0-9_-]/gi, '')}:v1 -->`
  );
}

function formatRows(rows, threshold) {
  if (!rows.length) return ['No changed source files were in scope.'];
  return [
    '| File | Lines | Status |',
    '| --- | ---: | --- |',
    ...rows.map(
      (row) =>
        `| \`${row.f}\` | ${Number(row.pct).toFixed(1)}% | ${row.pct >= threshold ? '✅' : '❌'} |`
    ),
  ];
}

/** Build the sticky markdown for a successful diff-coverage evaluation. */
export function buildDiffCoverageComment({
  workspace,
  rows,
  threshold = 80,
  failed,
}) {
  const marker = markerFor(workspace);
  const verdict = failed ? 'FAIL' : 'PASS';
  const lines = [
    marker,
    `## Diff coverage — ${workspace}`,
    '',
    `Threshold: **${threshold}%** — verdict: **${verdict}**`,
    '',
    ...formatRows(rows, threshold),
  ];
  return { marker, verdict, markdown: `${lines.join('\n')}\n`, rows, failed };
}

/** Build a failure comment when the summary or diff cannot be evaluated. */
export function buildDiffCoverageFailureComment({
  workspace,
  reason,
  threshold = 80,
}) {
  const marker = markerFor(workspace);
  const lines = [
    marker,
    `## Diff coverage — ${workspace}`,
    '',
    `Threshold: **${threshold}%** — verdict: **FAIL**`,
    '',
    `The diff-coverage verdict could not be computed: ${reason}`,
  ];
  return {
    marker,
    verdict: 'FAIL',
    markdown: `${lines.join('\n')}\n`,
    rows: [],
    failed: true,
  };
}

function changedFilesFromGit(repoRoot) {
  return execSync('git diff --name-only origin/main', {
    cwd: repoRoot,
    encoding: 'utf8',
  })
    .trim()
    .split('\n')
    .filter(Boolean);
}

/** Compute the comment from files on disk (or from injected test inputs). */
export function generateDiffCoverageComment({
  workspace,
  summaryPath,
  threshold = 80,
  repoRoot = process.cwd(),
  changed,
  rows,
}) {
  try {
    if (Array.isArray(rows)) {
      const failed = rows.some((row) => row.pct < threshold);
      return buildDiffCoverageComment({ workspace, rows, threshold, failed });
    }
    if (!existsSync(summaryPath)) {
      return buildDiffCoverageFailureComment({
        workspace,
        threshold,
        reason: `coverage summary not found: ${summaryPath}`,
      });
    }
    const summary = JSON.parse(readFileSync(summaryPath, 'utf8'));
    const changedList = changed ?? changedFilesFromGit(repoRoot);
    const computed = computeDiffCoverage({
      changed: changedList,
      summary,
      repoRoot,
      threshold,
      workspace: `${workspace}/`,
    });
    return buildDiffCoverageComment({
      workspace,
      rows: computed.rows,
      threshold,
      failed: computed.failed,
    });
  } catch (error) {
    return buildDiffCoverageFailureComment({
      workspace,
      threshold,
      reason: error.message,
    });
  }
}

/** Publish (or update) the sticky comment; never throws on API failures. */
export async function publishDiffCoverageComment({
  workspace,
  comments = {},
  token,
  repo,
  prNumber,
  fetchImpl,
}) {
  const comment = generateDiffCoverageComment({ workspace, ...comments });
  if (!token || !repo || !prNumber) {
    return {
      comment,
      posted: null,
      warning: 'missing GITHUB_TOKEN/GITHUB_REPOSITORY/PR_NUMBER',
    };
  }
  try {
    const posted = await upsertStickyComment({
      fetchImpl,
      repo,
      prNumber,
      token,
      body: comment.markdown,
      marker: comment.marker,
    });
    return { comment, posted };
  } catch (error) {
    return { comment, posted: null, warning: error.message };
  }
}

function parseArgs(argv) {
  const args = {
    workspace: null,
    summaryPath: null,
    threshold: 80,
    postComment: false,
    repoRoot: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--threshold') args.threshold = Number(argv[++i]);
    else if (arg === '--post-comment') args.postComment = true;
    else if (arg === '--repo-root') args.repoRoot = path.resolve(argv[++i]);
    else if (!args.workspace) args.workspace = arg;
    else if (!args.summaryPath) args.summaryPath = arg;
    else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  if (!['client', 'server'].includes(args.workspace)) {
    throw new Error('workspace must be client or server');
  }
  if (!args.summaryPath) throw new Error('summaryPath is required');
  if (!Number.isFinite(args.threshold)) throw new Error('invalid threshold');
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const repoRoot =
    args.repoRoot ||
    execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim();
  const result = await publishDiffCoverageComment({
    workspace: args.workspace,
    comments: {
      summaryPath: args.summaryPath,
      threshold: args.threshold,
      repoRoot,
    },
    token: process.env.GITHUB_TOKEN,
    repo: process.env.GITHUB_REPOSITORY,
    prNumber: process.env.PR_NUMBER,
    fetchImpl: fetch,
  });
  console.log(result.comment.markdown);
  if (result.warning) {
    console.log(`::warning::diff-coverage-comment: ${result.warning}`);
  } else if (result.posted) {
    console.log(
      `diff-coverage-comment: comment ${result.posted.action} (id ${result.posted.id})`
    );
  }
  process.exit(0);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    await main();
  } catch (error) {
    console.log(`::warning::diff-coverage-comment: ${error.message}`);
    process.exit(0);
  }
}
