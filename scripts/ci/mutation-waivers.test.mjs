import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  countWaivers,
  findWaiversInContent,
  parseWaiverLine,
  renderWaiverSummary,
} from './mutation-waivers.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const SCRIPT = path.join(ROOT, 'scripts/ci/mutation-waivers.mjs');

function tempDir(prefix = 'mutation-waivers-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFixture(root, relative, content) {
  const full = path.join(root, relative);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

function runCli(args) {
  try {
    return {
      status: 0,
      stdout: execFileSync(process.execPath, [SCRIPT, ...args], {
        cwd: ROOT,
        encoding: 'utf8',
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

describe('parseWaiverLine and findWaiversInContent', () => {
  it('parses a Stryker disable directive with a reason', () => {
    expect(
      parseWaiverLine(
        '// Stryker disable next-line ConditionalExpression: keep log path',
        'apps/server/src/a.ts',
        12
      )
    ).toEqual({
      file: 'apps/server/src/a.ts',
      line: 12,
      spec: 'next-line ConditionalExpression',
      reason: 'keep log path',
      valid: true,
    });
  });

  it('does not treat restore directives or normal code as waivers', () => {
    expect(
      parseWaiverLine('// Stryker restore ConditionalExpression', 'a.ts', 1)
    ).toBeNull();
    expect(
      parseWaiverLine('const value = "Stryker disable all";', 'a.ts', 1)
    ).toBeNull();
  });

  it('flags a disable comment without a reason as invalid', () => {
    const parsed = findWaiversInContent(
      [
        '// Stryker disable all: intentional compatibility path',
        '// Stryker disable next-line StringLiteral',
        '/* Stryker disable BooleanLiteral: legacy branch */',
      ].join('\n'),
      'apps/server/src/b.ts'
    );
    expect(parsed.entries).toHaveLength(2);
    expect(parsed.entries[0].reason).toBe('intentional compatibility path');
    expect(parsed.entries[1].reason).toBe('legacy branch');
    expect(parsed.violations).toHaveLength(1);
    expect(parsed.violations[0]).toMatchObject({
      file: 'apps/server/src/b.ts',
      line: 2,
      spec: 'next-line StringLiteral',
      reason: '',
      valid: false,
    });
  });
});

describe('countWaivers', () => {
  it('counts valid waivers and reports missing-reason violations fail-closed', () => {
    const root = tempDir();
    writeFixture(
      root,
      'apps/server/src/a.ts',
      '// Stryker disable next-line StringLiteral: reason one\nexport const a = 1;\n'
    );
    writeFixture(
      root,
      'apps/server/tests/a.unit.test.ts',
      '// Stryker disable all\nexport const b = 2;\n'
    );
    const report = countWaivers({
      root,
      release: 'v1.2.3',
      now: '2026-12-23T00:00:00.000Z',
    });
    expect(report).toMatchObject({
      version: 1,
      kind: 'mutation-waiver-count',
      release: 'v1.2.3',
      total: 2,
      valid: 1,
      invalid: 1,
      ok: false,
      filesScanned: 2,
    });
    expect(report.entries[0]).toMatchObject({
      file: 'apps/server/src/a.ts',
      reason: 'reason one',
      release: 'v1.2.3',
    });
    expect(report.violations[0]).toMatchObject({
      file: 'apps/server/tests/a.unit.test.ts',
      reason: '',
    });
    const summary = renderWaiverSummary(report);
    expect(summary).toContain('Mutation waivers — release v1.2.3');
    expect(summary).toContain('Without reason (violations):** 1');
    expect(summary).toContain('apps/server/tests/a.unit.test.ts');
  });

  it('returns zero counts when source directories are absent', () => {
    const report = countWaivers({ root: tempDir(), release: 'v0.0.1' });
    expect(report.total).toBe(0);
    expect(report.ok).toBe(true);
  });
});

describe('CLI', () => {
  it('writes waivers.json and summary for a valid release fixture', () => {
    const root = tempDir();
    const outDir = tempDir();
    writeFixture(
      root,
      'apps/server/src/a.ts',
      '// Stryker disable next-line BooleanLiteral: why\n'
    );
    const out = path.join(outDir, 'waivers.json');
    const summary = path.join(outDir, 'waivers-summary.md');
    const result = runCli([
      'count',
      '--root',
      root,
      '--release',
      'v1.2.3',
      '--out',
      out,
      '--summary',
      summary,
    ]);
    expect(result.status).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.release).toBe('v1.2.3');
    expect(report.total).toBe(1);
    expect(report.ok).toBe(true);
    expect(fs.readFileSync(summary, 'utf8')).toContain('v1.2.3');
  });

  it('exits 1 when a disable comment has no reason and exits 2 on bad usage', () => {
    const root = tempDir();
    const outDir = tempDir();
    writeFixture(root, 'apps/server/src/a.ts', '// Stryker disable all\n');
    const result = runCli([
      'count',
      '--root',
      root,
      '--release',
      'v1.2.3',
      '--out',
      path.join(outDir, 'waivers.json'),
      '--summary',
      path.join(outDir, 'summary.md'),
    ]);
    expect(result.status).toBe(1);
    expect(runCli(['unknown']).status).toBe(2);
    expect(runCli(['count', '--bad', 'x']).status).toBe(2);
  });
});
