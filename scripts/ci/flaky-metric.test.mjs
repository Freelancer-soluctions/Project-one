import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  aggregate,
  buildProposals,
  isProtectedPath,
  parseJUnit,
  readRunSha,
  rewriteQuarantine,
} from './flaky-metric.mjs';
import { parseQuarantine } from './quarantine-exclude.mjs';

const tmpDirs = [];

function makeDataDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flaky-metric-'));
  tmpDirs.push(dir);
  return dir;
}

function junit(cases) {
  const cells = cases
    .map(
      (c) =>
        `<testcase classname="${c.classname}" name="${c.name}">${
          c.failed ? '<failure>boom</failure>' : ''
        }</testcase>`
    )
    .join('');
  return `<testsuite>${cells}</testsuite>`;
}

function writeRun(dir, runId, sha, cases) {
  const runDir = path.join(dir, runId);
  fs.mkdirSync(runDir, { recursive: true });
  if (sha) {
    fs.writeFileSync(
      path.join(runDir, 'run-metadata.json'),
      JSON.stringify({ sha })
    );
  }
  const junitPath = path.join(runDir, 'junit.xml');
  fs.writeFileSync(junitPath, junit(cases));
  return junitPath;
}

afterEach(() => {
  while (tmpDirs.length) {
    fs.rmSync(tmpDirs.pop(), { recursive: true, force: true });
  }
});

describe('parseJUnit', () => {
  it('reads pass/fail per testcase', () => {
    const cases = parseJUnit(
      junit([
        { classname: 'src/a.test.ts', name: 'passes' },
        { classname: 'src/a.test.ts', name: 'fails', failed: true },
      ])
    );
    expect(cases.map((c) => c.failed)).toEqual([false, true]);
  });
});

describe('readRunSha', () => {
  it('finds run-metadata.json in a parent run directory', () => {
    const dir = makeDataDir();
    const junitPath = writeRun(dir, '123', 'abc1234', [
      { classname: 'src/a.test.ts', name: 'x' },
    ]);
    expect(readRunSha(junitPath)).toBe('abc1234');
  });

  it('returns null when no metadata exists', () => {
    const dir = makeDataDir();
    const junitPath = writeRun(dir, '123', null, [
      { classname: 'src/a.test.ts', name: 'x' },
    ]);
    expect(readRunSha(junitPath)).toBeNull();
  });
});

describe('aggregate cross-run detection', () => {
  it('flags a test with flippant outcomes on the same SHA', () => {
    const dir = makeDataDir();
    const shaLiteral = 'sha-same';
    const files = [
      writeRun(dir, 'run1', shaLiteral, [
        { classname: 'src/a.test.ts', name: 'flips' },
      ]),
      writeRun(dir, 'run2', shaLiteral, [
        { classname: 'src/a.test.ts', name: 'flips', failed: true },
      ]),
    ];
    const shaByJUnit = new Map(files.map((f) => [f, readRunSha(f)]));
    const result = aggregate(files, new Map(), { shaByJUnit });
    expect(result.crossRunFlaky).toHaveLength(1);
    expect(result.crossRunFlaky[0].crossRunFlaky[0]).toMatchObject({
      sha: shaLiteral,
      passed: 1,
      failed: 1,
      runs: 2,
    });
  });

  it('does not flag a stable test across runs of the same SHA', () => {
    const dir = makeDataDir();
    const files = [
      writeRun(dir, 'run1', 'sha-1', [
        { classname: 'src/a.test.ts', name: 'stable' },
      ]),
      writeRun(dir, 'run2', 'sha-1', [
        { classname: 'src/a.test.ts', name: 'stable' },
      ]),
    ];
    const shaByJUnit = new Map(files.map((f) => [f, readRunSha(f)]));
    const result = aggregate(files, new Map(), { shaByJUnit });
    expect(result.crossRunFlaky).toHaveLength(0);
  });

  it('does not flag with fewer than 2 runs on the same SHA', () => {
    const dir = makeDataDir();
    const files = [
      writeRun(dir, 'run1', 'sha-1', [
        { classname: 'src/a.test.ts', name: 'solo', failed: true },
      ]),
    ];
    const shaByJUnit = new Map(files.map((f) => [f, readRunSha(f)]));
    const result = aggregate(files, new Map(), { shaByJUnit });
    expect(result.crossRunFlaky).toHaveLength(0);
  });

  it('flags failure-rate >= 3 failures in the last 5 runs', () => {
    const dir = makeDataDir();
    const files = ['1', '2', '3', '4', '5'].map((run, i) =>
      writeRun(dir, `run-${run}`, 'sha-x', [
        {
          classname: 'src/b.test.ts',
          name: 'flickers',
          failed: i < 3,
        },
      ])
    );
    const result = aggregate(files, new Map());
    expect(result.failureRateFlaky).toHaveLength(1);
    expect(result.failureRateFlaky[0].recentFailures).toBe(3);
  });
});

describe('isProtectedPath', () => {
  it('matches auth, payments, migrations, contract and security paths', () => {
    expect(
      isProtectedPath('apps/server/src/modules/auth/auth.unit.test.ts')
    ).toBe(true);
    expect(
      isProtectedPath('apps/server/src/modules/pagos/pago.unit.test.ts')
    ).toBe(true);
    expect(
      isProtectedPath('apps/server/prisma/migrations/001/migration.test.ts')
    ).toBe(true);
    expect(
      isProtectedPath('apps/server/tests/contract/x.contract.test.ts')
    ).toBe(true);
    expect(
      isProtectedPath('apps/server/src/modules/security/gate.unit.test.ts')
    ).toBe(true);
  });

  it('does not match ordinary paths', () => {
    expect(
      isProtectedPath('apps/client/src/components/ui/calendar.ui.test.jsx')
    ).toBe(false);
  });
});

describe('buildProposals', () => {
  const baseRecord = {
    file: 'apps/server/src/modules/events/events.unit.test.ts',
    name: 'Events > lists events',
    runs: 12,
    passed: 8,
    passRate: 0.667,
    flakyRuns: 0,
    recentFailures: 3,
    consecutivePasses: 0,
    crossRunFlaky: [],
  };

  it('proposes quarantine for a candidate and skips protected paths', () => {
    const result = {
      candidates: [baseRecord],
      crossRunFlaky: [],
      failureRateFlaky: [],
      records: [baseRecord],
    };
    const proposals = buildProposals({
      result,
      quarantineEntries: [],
      today: '2026-12-26',
    });
    expect(proposals.additions).toEqual([
      expect.objectContaining({
        test: baseRecord.name,
        file: baseRecord.file,
        date: '2026-12-26',
        owner: 'unassigned',
      }),
    ]);

    const protectedRecord = {
      ...baseRecord,
      file: 'apps/server/src/modules/auth/auth.unit.test.ts',
      name: 'Auth > rejects invalid token',
    };
    const blocked = buildProposals({
      result: { ...result, candidates: [protectedRecord] },
      quarantineEntries: [],
    });
    expect(blocked.additions).toHaveLength(0);
    expect(blocked.blockedProtected).toEqual([
      { test: protectedRecord.name, file: protectedRecord.file },
    ]);
  });

  it('does not propose a test already in quarantine', () => {
    const result = {
      candidates: [baseRecord],
      crossRunFlaky: [],
      failureRateFlaky: [],
      records: [baseRecord],
    };
    const proposals = buildProposals({
      result,
      quarantineEntries: [{ test: baseRecord.name, file: baseRecord.file }],
    });
    expect(proposals.additions).toHaveLength(0);
  });

  it('proposes removal after N consecutive passing runs', () => {
    const record = { ...baseRecord, consecutivePasses: 5 };
    const proposals = buildProposals({
      result: {
        candidates: [],
        crossRunFlaky: [],
        failureRateFlaky: [],
        records: [record],
      },
      quarantineEntries: [{ test: record.name, file: record.file }],
      consecutiveRuns: 5,
    });
    expect(proposals.removals).toEqual([
      {
        test: record.name,
        file: record.file,
        consecutivePasses: 5,
      },
    ]);
  });
});

describe('rewriteQuarantine', () => {
  const header = '# comment\nquarantine: []\n# trailing\n';

  it('adds entries without modifying the file outside the list', () => {
    const next = rewriteQuarantine(header, [
      {
        test: 'Events > a',
        file: 'apps/server/src/a.unit.test.ts',
        date: '2026-12-26',
        reason: 'flaky',
        owner: 'unassigned',
      },
    ]);
    expect(next).toContain('quarantine:\n  - test: "Events > a"');
    expect(next).toContain('# trailing');
    const parsed = parseQuarantine(next);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].file).toBe('apps/server/src/a.unit.test.ts');
  });

  it('removes an existing entry by test and file', () => {
    const withEntry = rewriteQuarantine(header, [
      {
        test: 'Events > a',
        file: 'apps/server/src/a.unit.test.ts',
        date: '2026-12-26',
        reason: 'flaky',
        owner: 'unassigned',
      },
    ]);
    const next = rewriteQuarantine(
      withEntry,
      [],
      [{ test: 'Events > a', file: 'apps/server/src/a.unit.test.ts' }]
    );
    expect(parseQuarantine(next)).toHaveLength(0);
  });
});
