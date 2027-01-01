import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runChangedTests } from './pre-push-tests.mjs';

const temporaryRoots = [];
const dbAvailable = async () => true;
const dbUnavailable = async () => false;

afterEach(() => {
  for (const root of temporaryRoots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function makeRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pre-push-tests-'));
  temporaryRoots.push(root);
  return root;
}

function makeRunner({
  scopedStatus = 0,
  testCount = 1,
  report = 'valid',
  fullStatus = 0,
} = {}) {
  const commands = [];
  const runCommand = (args, { cwd }) => {
    commands.push({ args, cwd });
    if (args[0] === 'run' && args[1] === 'test:changed') {
      if (report !== 'missing') {
        const output = args.find((arg) => arg.startsWith('--outputFile.json='));
        const resultPath = output.slice('--outputFile.json='.length);
        fs.writeFileSync(
          path.resolve(cwd, resultPath),
          report === 'invalid'
            ? '{invalid json'
            : JSON.stringify({ numTotalTests: testCount })
        );
      }
      return { status: scopedStatus };
    }
    return { status: fullStatus };
  };
  return { commands, runCommand };
}

describe('runChangedTests', () => {
  it('skips with a warning and exits 0 when PostgreSQL is unavailable', async () => {
    const { commands, runCommand } = makeRunner();

    const status = await runChangedTests('apps/server', {
      root: makeRoot(),
      runCommand,
      isDatabaseAvailable: dbUnavailable,
    });

    expect(status).toBe(0);
    expect(commands).toHaveLength(0);
  });

  it('runs only changed tests when the DB is available and tests ran', async () => {
    const { commands, runCommand } = makeRunner({ testCount: 3 });

    const status = await runChangedTests('apps/server', {
      root: makeRoot(),
      runCommand,
      isDatabaseAvailable: dbAvailable,
    });

    expect(status).toBe(0);
    expect(commands).toHaveLength(1);
    expect(commands[0].args).toContain('test:changed');
  });

  it('skips with a warning and no fallback when changed tests executed 0 tests', async () => {
    const { commands, runCommand } = makeRunner({ testCount: 0 });

    const status = await runChangedTests('apps/client', {
      root: makeRoot(),
      runCommand,
      isDatabaseAvailable: dbAvailable,
    });

    expect(status).toBe(0);
    expect(commands).toHaveLength(1);
    expect(commands[0].args).toContain('test:changed');
  });

  it('propagates a scoped failure (e.g. DB error) without falling back', async () => {
    const { commands, runCommand } = makeRunner({
      scopedStatus: 1,
      testCount: 0,
    });

    const status = await runChangedTests('apps/server', {
      root: makeRoot(),
      runCommand,
      isDatabaseAvailable: dbAvailable,
    });

    expect(status).toBe(1);
    expect(commands).toHaveLength(1);
  });

  it('falls back to the full unit suite when the JSON report is missing or malformed', async () => {
    for (const report of ['missing', 'invalid']) {
      const { commands, runCommand } = makeRunner({ report });

      const status = await runChangedTests('apps/client', {
        root: makeRoot(),
        runCommand,
        isDatabaseAvailable: dbAvailable,
      });

      expect(status).toBe(0);
      expect(commands).toHaveLength(2);
      expect(commands[1].args).toContain('test:unit');
    }
  });

  it('returns a full-suite failure from the valid fallback path', async () => {
    const { commands, runCommand } = makeRunner({
      report: 'missing',
      fullStatus: 1,
    });

    const status = await runChangedTests('apps/client', {
      root: makeRoot(),
      runCommand,
      isDatabaseAvailable: dbAvailable,
    });

    expect(status).toBe(1);
    expect(commands).toHaveLength(2);
  });

  it('rejects an unknown workspace without touching the DB or running tests', async () => {
    const { commands, runCommand } = makeRunner();

    const status = await runChangedTests('apps/unknown', {
      root: makeRoot(),
      runCommand,
      isDatabaseAvailable: dbAvailable,
    });

    expect(status).toBe(2);
    expect(commands).toHaveLength(0);
  });
});
