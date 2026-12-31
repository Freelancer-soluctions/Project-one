import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  appendHistoryEntry,
  buildHistoryEntry,
  latestHistoryEntry,
  parseHistory,
  readHistoryFile,
  totalsFromSummary,
} from './coverage-history.mjs';

const tmpRoots = [];
afterEach(() => {
  for (const root of tmpRoots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

function metric(pct) {
  return { total: 100, covered: pct, skipped: 0, pct };
}

function summary(statements, branches, functions, lines) {
  return {
    total: {
      statements: metric(statements),
      branches: metric(branches),
      functions: metric(functions),
      lines: metric(lines),
    },
  };
}

describe('coverage trend history', () => {
  it('builds an entry with date and per-workspace totals', () => {
    const entry = buildHistoryEntry({
      date: '2026-12-01',
      clientSummary: summary(65.123, 52.781, 55.07, 65.32),
      serverSummary: summary(42.36, 43.43, 32.32, 42.3),
    });

    expect(entry).toEqual({
      date: '2026-12-01',
      client: {
        statements: 65.12,
        branches: 52.78,
        functions: 55.07,
        lines: 65.32,
      },
      server: {
        statements: 42.36,
        branches: 43.43,
        functions: 32.32,
        lines: 42.3,
      },
    });
  });

  it('appends a history entry and updates latest', () => {
    const history = { version: 1, latest: null, history: [] };
    const entry = {
      date: '2026-12-01',
      client: { statements: 65, branches: 52, functions: 55, lines: 65 },
      server: { statements: 42, branches: 43, functions: 32, lines: 42 },
    };

    const updated = appendHistoryEntry(history, entry);

    expect(updated.history).toHaveLength(1);
    expect(updated.latest).toEqual(entry);
    expect(latestHistoryEntry(updated)).toEqual(entry);
    expect(history.history).toHaveLength(0);
  });

  it('fails with a clear error when the history file is missing', () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'coverage-history-'));
    tmpRoots.push(root);
    expect(() => readHistoryFile(path.join(root, 'missing.json'))).toThrow(
      'Coverage history file not found'
    );
  });

  it('fails with a clear error when the history file is corrupt', () => {
    expect(() => parseHistory('{not json')).toThrow('is corrupt: invalid JSON');
    expect(() =>
      parseHistory(JSON.stringify({ version: 1, history: 'x' }))
    ).toThrow('history must be an array');
    expect(() =>
      parseHistory(JSON.stringify({ version: 2, history: [] }))
    ).toThrow('unsupported version');
  });

  it('records an append-only history file on disk', () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'coverage-history-'));
    tmpRoots.push(root);
    const historyPath = path.join(root, 'coverage-history.json');
    const clientSummary = summary(60, 50, 40, 60);
    const serverSummary = summary(40, 30, 20, 40);
    writeFileSync(
      historyPath,
      JSON.stringify({ version: 1, latest: null, history: [] })
    );

    const history = readHistoryFile(historyPath);
    const updated = appendHistoryEntry(
      history,
      buildHistoryEntry({ date: '2026-12-02', clientSummary, serverSummary })
    );
    writeFileSync(historyPath, `${JSON.stringify(updated, null, 2)}\n`);

    const parsed = JSON.parse(readFileSync(historyPath, 'utf8'));
    expect(parsed.history).toHaveLength(1);
    expect(parsed.latest.date).toBe('2026-12-02');
    expect(parsed.latest.client.lines).toBe(60);
    expect(() => totalsFromSummary({}, 'x')).toThrow('no total.statements.pct');
  });
});
