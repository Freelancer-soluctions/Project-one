import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  analyzeMutationCoverage,
  evaluateCriticalGate,
  loadMutationReport,
  toWorkspaceRelative,
} from './mutation-coverage-cross.mjs';

const tmpRoots = [];
afterEach(() => {
  for (const root of tmpRoots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

function mutant(status, line = 1) {
  return {
    status,
    location: { start: { line, column: 0 } },
    mutatorName: 'ArithmeticOperator',
    replacement: '-',
  };
}

describe('mutation × coverage cross-analysis', () => {
  it('buckets mutants per file and identifies covered-but-surviving files', () => {
    const report = {
      files: {
        'src/modules/auth/service.ts': {
          mutants: [mutant('Killed'), mutant('NoCoverage'), mutant('Survived')],
        },
        'src/modules/users/dao.ts': {
          mutants: [mutant('Survived'), mutant('NoCoverage')],
        },
      },
    };
    const coverage = new Map([
      ['src/modules/auth/service.ts', { covered: true }],
      ['src/modules/users/dao.ts', { covered: false }],
    ]);

    const analysis = analyzeMutationCoverage({
      report,
      coverage,
      workspaceRoot: '/repo/apps/server',
    });

    const auth = analysis.files.find(
      (f) => f.file === 'src/modules/auth/service.ts'
    );
    expect(auth).toMatchObject({
      killed: 1,
      uncovered: 1,
      coveredButSurviving: 1,
    });
    expect(auth.survivors).toHaveLength(1);
    const users = analysis.files.find(
      (f) => f.file === 'src/modules/users/dao.ts'
    );
    expect(users).toMatchObject({
      uncovered: 2,
      coveredButSurviving: 0,
      killed: 0,
    });
    expect(analysis.totals).toMatchObject({
      files: 2,
      killed: 1,
      uncovered: 3,
      coveredButSurviving: 1,
    });
  });

  it('loads and merges per-shard mutation.json reports', () => {
    const root = mkdtempSync(path.join(os.tmpdir(), 'mutation-cross-'));
    tmpRoots.push(root);
    mkdirSync(path.join(root, 'shard-1'), { recursive: true });
    mkdirSync(path.join(root, 'shard-2'), { recursive: true });
    writeFileSync(
      path.join(root, 'shard-1', 'mutation.json'),
      JSON.stringify({
        files: { 'src/a.ts': { mutants: [mutant('Killed')] } },
      })
    );
    writeFileSync(
      path.join(root, 'shard-2', 'mutation.json'),
      JSON.stringify({
        files: { 'src/a.ts': { mutants: [mutant('Survived')] } },
      })
    );

    const report = loadMutationReport(root);

    expect(report.files['src/a.ts'].mutants).toHaveLength(2);
  });

  it('normalizes absolute and app-prefixed paths to workspace-relative paths', () => {
    const workspaceRoot = path.resolve('/repo/apps/server');
    expect(
      toWorkspaceRelative('/repo/apps/server/src/a.ts', {
        root: '/repo',
        workspaceRoot,
      })
    ).toBe('src/a.ts');
    expect(
      toWorkspaceRelative('apps/server/src/a.ts', {
        root: '/repo',
        workspaceRoot,
      })
    ).toBe('src/a.ts');
    expect(
      toWorkspaceRelative('src/a.ts', { root: '/repo', workspaceRoot })
    ).toBe('src/a.ts');
  });

  it('fails the gate when an enforced critical path has covered-but-surviving mutants', () => {
    const analysis = {
      files: [
        {
          file: 'src/modules/auth/service.ts',
          coveredButSurviving: 2,
          survivors: [
            {
              file: 'src/modules/auth/service.ts',
              line: 10,
              mutatorName: 'BooleanLiteral',
              replacement: 'true',
            },
          ],
        },
      ],
    };
    const criticalPaths = {
      paths: [
        {
          workspace: 'server',
          path: 'src/modules/auth/service.ts',
          status: 'enforced',
        },
        {
          workspace: 'server',
          path: 'src/modules/users/dao.ts',
          status: 'exempt',
        },
      ],
    };

    const gate = evaluateCriticalGate({
      analysis,
      criticalPaths,
      workspace: 'server',
    });

    expect(gate.passed).toBe(false);
    expect(gate.enforcedChecked).toBe(1);
    expect(gate.violations[0]).toMatchObject({
      file: 'src/modules/auth/service.ts',
      count: 2,
    });
  });

  it('passes when enforced critical paths have no covered-but-surviving mutants', () => {
    const analysis = {
      files: [
        {
          file: 'src/modules/auth/service.ts',
          coveredButSurviving: 0,
          survivors: [],
        },
      ],
    };
    const gate = evaluateCriticalGate({
      analysis,
      criticalPaths: {
        paths: [
          {
            workspace: 'server',
            path: 'src/modules/auth/service.ts',
            status: 'enforced',
          },
        ],
      },
      workspace: 'server',
    });

    expect(gate.passed).toBe(true);
    expect(gate.violations).toEqual([]);
  });
});
