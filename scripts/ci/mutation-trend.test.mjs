import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  appendTrendEntry,
  badgeColor,
  buildBadgeJson,
  formatScore,
  loadTrendHistory,
  recordTrend,
  renderBadgeSvg,
  verifyMutationTrend,
} from './mutation-trend.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));

function tempDir(prefix = 'mutation-trend-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFixture(root, relative, content) {
  const full = path.join(root, relative);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function fixtureReport() {
  return {
    schemaVersion: '1.0',
    thresholds: { high: 80, low: 60, break: null },
    files: {
      'apps/server/src/modules/auth/service.ts': {
        mutants: [
          {
            id: 1,
            mutatorName: 'ConditionalExpression',
            status: 'Killed',
            location: { start: { line: 1, column: 1 } },
          },
          {
            id: 2,
            mutatorName: 'BooleanLiteral',
            status: 'Survived',
            location: { start: { line: 2, column: 1 } },
          },
        ],
      },
    },
  };
}

function writeTrendFixture() {
  const root = tempDir();
  writeFixture(
    root,
    '.config/stryker-baseline.json',
    JSON.stringify({
      version: 1,
      status: 'recorded',
      score: 50,
      thresholds: { high: 80, low: 60 },
    })
  );
  writeFixture(
    root,
    'reports/mutation/mutation.json',
    JSON.stringify(fixtureReport())
  );
  writeFixture(
    root,
    'apps/server/src/waiver.ts',
    '// Stryker disable next-line BooleanLiteral: keep branch\n'
  );
  writeFixture(
    root,
    'reports/mutation/trend-history.json',
    JSON.stringify({
      version: 1,
      kind: 'mutation-trend-history',
      entries: [
        {
          recordedAt: '2026-12-01T00:00:00.000Z',
          commit: 'old-recent',
          runId: 'run-1',
          score: 55,
        },
        {
          recordedAt: '2026-10-01T00:00:00.000Z',
          commit: 'old-expired',
          runId: 'run-0',
          score: 60,
        },
      ],
    })
  );
  return root;
}

describe('badge generation', () => {
  it('maps scores to green/yellow/red/grey colors', () => {
    expect(badgeColor(80, { high: 80, low: 60 })).toBe('#4c1');
    expect(badgeColor(60, { high: 80, low: 60 })).toBe('#dfb317');
    expect(badgeColor(59.9, { high: 80, low: 60 })).toBe('#e05d44');
    expect(badgeColor(null)).toBe('#9f9f9f');
  });

  it('renders a local SVG badge and badge JSON', () => {
    const svg = renderBadgeSvg({
      score: 50,
      thresholds: { high: 80, low: 60 },
    });
    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('mutation score');
    expect(svg).toContain('50%');
    expect(svg).toContain('#e05d44');
    expect(svg).not.toContain('<script');
    expect(
      buildBadgeJson({
        score: 50,
        thresholds: { high: 80, low: 60 },
        generatedAt: '2026-12-23T00:00:00.000Z',
      })
    ).toMatchObject({
      schemaVersion: 1,
      label: 'mutation score',
      message: '50%',
      color: '#e05d44',
      score: 50,
    });
    expect(formatScore(null)).toBe('n/a');
  });
});

describe('trend history retention', () => {
  it('appends entries and prunes entries older than retentionDays', () => {
    const history = {
      version: 1,
      entries: [
        { recordedAt: '2026-12-01T00:00:00.000Z', runId: 'a', score: 55 },
        { recordedAt: '2026-10-01T00:00:00.000Z', runId: 'old', score: 60 },
      ],
    };
    const updated = appendTrendEntry(
      history,
      { recordedAt: '2026-12-23T00:00:00.000Z', runId: 'b', score: 50 },
      { retentionDays: 30, now: '2026-12-23T00:00:00.000Z' }
    );
    expect(updated.retentionDays).toBe(30);
    expect(updated.entries.map((entry) => entry.runId)).toEqual(['a', 'b']);
  });

  it('rejects retention outside 14-30 days and invalid history dates', () => {
    expect(() =>
      appendTrendEntry(
        { version: 1, entries: [] },
        { recordedAt: '2026-12-23T00:00:00.000Z' },
        { retentionDays: 13, now: '2026-12-23T00:00:00.000Z' }
      )
    ).toThrow(/between 14 and 30/);
    expect(() =>
      appendTrendEntry(
        { version: 1, entries: [{ recordedAt: 'not-a-date' }] },
        { recordedAt: '2026-12-23T00:00:00.000Z' },
        { retentionDays: 30, now: '2026-12-23T00:00:00.000Z' }
      )
    ).toThrow(/invalid recordedAt/);
  });
});

describe('recordTrend', () => {
  it('writes history, badge, HTML scoreboard and summary with waivers', () => {
    const root = writeTrendFixture();
    const result = recordTrend({
      root,
      reportPath: 'reports/mutation/mutation.json',
      historyPath: 'reports/mutation/trend-history.json',
      outDir: 'reports/mutation',
      baselinePath: '.config/stryker-baseline.json',
      commit: 'abc123',
      runId: 'run-2',
      ref: 'main',
      verdict: 'pass',
      retentionDays: 30,
      now: '2026-12-23T00:00:00.000Z',
    });

    expect(result.entry).toMatchObject({
      score: 50,
      detected: 1,
      undetected: 1,
      mutantCount: 2,
      verdict: 'pass',
      waiverCount: 1,
      waiverViolations: 0,
      badgeMessage: '50%',
    });
    expect(result.history.entries).toHaveLength(2);
    expect(result.history.entries.map((entry) => entry.commit)).toEqual([
      'old-recent',
      'abc123',
    ]);
    expect(fs.existsSync(result.historyPath)).toBe(true);
    expect(fs.existsSync(result.badgeSvgPath)).toBe(true);
    expect(fs.existsSync(result.badgeJsonPath)).toBe(true);
    expect(fs.existsSync(result.htmlPath)).toBe(true);
    expect(fs.readFileSync(result.badgeSvgPath, 'utf8')).toContain('50%');
    expect(fs.readFileSync(result.badgeJsonPath, 'utf8')).toContain(
      '"message": "50%"'
    );
    const html = fs.readFileSync(result.htmlPath, 'utf8');
    expect(html).toContain('<!-- mutation-trend-report -->');
    expect(html).toContain('Mutation testing trend');
    expect(html).toContain('50%');
    expect(html).toContain('badge.svg');
    expect(html).toContain('trend-history.json');
    expect(html).toContain('Waivers:</strong> 1');
    expect(result.summary).toContain('Mutation trend (advisory)');
    expect(result.summary).toContain('50%');
    expect(result.summary).toContain('badge.svg');
    expect(loadTrendHistory(result.historyPath).entries).toHaveLength(2);
  });

  it('fails closed on corrupt history or missing report', () => {
    const root = writeTrendFixture();
    writeFixture(root, 'reports/mutation/trend-history.json', '{bad json');
    expect(() =>
      recordTrend({
        root,
        reportPath: 'reports/mutation/mutation.json',
        historyPath: 'reports/mutation/trend-history.json',
        outDir: 'reports/mutation',
        now: '2026-12-23T00:00:00.000Z',
      })
    ).toThrow(/unreadable/);
    expect(() =>
      recordTrend({
        root,
        reportPath: 'reports/mutation/missing.json',
        historyPath: 'reports/mutation/h2.json',
        outDir: 'reports/mutation',
        now: '2026-12-23T00:00:00.000Z',
      })
    ).toThrow(/report missing/);
  });

  it('rejects an invalid retention value before writing', () => {
    const root = writeTrendFixture();
    expect(() =>
      recordTrend({
        root,
        retentionDays: 31,
        now: '2026-12-23T00:00:00.000Z',
      })
    ).toThrow(/between 14 and 30/);
  });
});

describe('verifyMutationTrend', () => {
  const files = [
    '.github/workflows/coverage-mutation-nightly.yml',
    '.github/workflows/mutation-waivers-release.yml',
    'scripts/ci/mutation-trend.mjs',
    'scripts/ci/mutation-waivers.mjs',
    'scripts/ci/mutation-baseline.mjs',
    'docs/ci-cd/mutation-trend.md',
    'docs/traceability/ci-mutation-trend.md',
    'docs/ci-cd/ci-cd-pipeline-empresarial.md',
  ];

  function copyLayout() {
    const root = tempDir('mutation-trend-verify-');
    for (const relative of files) {
      const target = path.join(root, relative);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(path.join(ROOT, relative), target);
    }
    return root;
  }

  it('passes on the real repository', () => {
    const result = verifyMutationTrend();
    expect(result.ok).toBe(true);
    expect(result.failures).toEqual([]);
  });

  it('fails closed when retention or release trigger is tampered', () => {
    const root = copyLayout();
    const workflowPath = path.join(
      root,
      '.github/workflows/coverage-mutation-nightly.yml'
    );
    fs.writeFileSync(
      workflowPath,
      fs
        .readFileSync(workflowPath, 'utf8')
        .replace('retention-days: 30', 'retention-days: 45')
    );
    const releasePath = path.join(
      root,
      '.github/workflows/mutation-waivers-release.yml'
    );
    fs.writeFileSync(
      releasePath,
      fs.readFileSync(releasePath, 'utf8').replace('release:', 'push:')
    );
    const result = verifyMutationTrend({ root });
    expect(result.ok).toBe(false);
    expect(result.failures).toEqual(
      expect.arrayContaining([
        'trend artifact retention configured within 14-30 days',
        'release workflow counts waivers on release event',
      ])
    );
  });

  it('fails when docs or pipeline marker are missing', () => {
    const root = copyLayout();
    fs.writeFileSync(path.join(root, 'docs/ci-cd/mutation-trend.md'), 'x');
    const pipelinePath = path.join(
      root,
      'docs/ci-cd/ci-cd-pipeline-empresarial.md'
    );
    fs.writeFileSync(
      pipelinePath,
      fs
        .readFileSync(pipelinePath, 'utf8')
        .replace('ci-mutation-trend [ADVISORY] (exists)', 'missing')
    );
    const result = verifyMutationTrend({ root });
    expect(result.ok).toBe(false);
    expect(result.failures).toEqual(
      expect.arrayContaining([
        'doc exists with pending staging validation',
        'pipeline marker present',
      ])
    );
  });
});
