import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  aggregateModuleCoverage,
  applyModuleFloorsToBaseline,
  listModules,
  renderModuleThresholds,
  upsertModuleThresholds,
} from './coverage-module-floors.mjs';

const tmpRoots = [];
afterEach(() => {
  for (const root of tmpRoots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

function makeWorkspace(modules) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'module-floors-'));
  tmpRoots.push(root);
  for (const name of modules) {
    mkdirSync(path.join(root, 'src', 'modules', name), { recursive: true });
  }
  return root;
}

function metric(total, covered) {
  return {
    total,
    covered,
    skipped: 0,
    pct: total === 0 ? 100 : (covered / total) * 100,
  };
}

function fileMetrics(covered, total = 100) {
  return Object.fromEntries(
    ['statements', 'branches', 'functions', 'lines'].map((m) => [
      m,
      metric(total, covered),
    ])
  );
}

describe('per-module coverage floors generator', () => {
  it('aggregates coverage per module directory and rounds down', () => {
    const root = makeWorkspace(['auth', 'users']);
    const summary = {
      total: fileMetrics(50),
      [path.join(root, 'src', 'modules', 'auth', 'service.ts')]: fileMetrics(
        50,
        70
      ),
      [path.join(root, 'src', 'modules', 'auth', 'dao.ts')]: fileMetrics(100),
      [path.join(root, 'src', 'modules', 'users', 'dao.ts')]: fileMetrics(
        33,
        81
      ),
    };

    const modules = aggregateModuleCoverage({ summary, workspaceRoot: root });

    expect(listModules(root)).toEqual(['auth', 'users']);
    expect(modules.auth.statements).toBe(88.23);
    expect(modules.users.statements).toBe(40.74);
    expect(modules.users.branches).toBe(40.74);
  });

  it('inserts module floors into the thresholds block and replaces them on rerun', () => {
    const config = [
      'export default defineConfig({',
      '  test: {',
      '    coverage: {',
      '      thresholds: {',
      '        statements: 50,',
      '        branches: 50,',
      '        functions: 50,',
      '        lines: 50,',
      '      },',
      '    },',
      '  },',
      '});',
      '',
    ].join('\n');
    const modules = {
      auth: { statements: 75, branches: 60, functions: 70, lines: 80 },
      users: { statements: 40, branches: 30, functions: 20, lines: 10 },
    };

    const first = upsertModuleThresholds(config, modules);
    expect(first).toContain("'src/modules/auth/**'");
    expect(first).toContain("'src/modules/users/**'");
    expect(first).toContain('statements: 75,');
    expect(first.indexOf('src/modules/auth/**')).toBeLessThan(
      first.indexOf('src/modules/users/**')
    );
    expect(first).toMatch(/\n {6}\},\n {4}\},\n {2}\},\n\}\);/);

    const updated = upsertModuleThresholds(first, {
      auth: { statements: 90, branches: 80, functions: 80, lines: 90 },
    });
    expect(updated).toContain('statements: 90,');
    expect(updated).not.toContain('statements: 75,');
    expect(updated).not.toContain('src/modules/users/**');
    expect(updated.match(/coverage-module-floors:start/g)).toHaveLength(1);
  });

  it('keeps baseline module floors in lockstep with generated globs', () => {
    const baseline = {
      version: 1,
      thresholds: {
        server: {
          statements: 42,
          'src/modules/**/schemas/**': {
            statements: 100,
            branches: 100,
            functions: 100,
            lines: 100,
          },
          'src/modules/old/**': {
            statements: 10,
            branches: 10,
            functions: 10,
            lines: 10,
          },
        },
      },
    };
    const modules = {
      auth: { statements: 75, branches: 60, functions: 70, lines: 80 },
    };

    applyModuleFloorsToBaseline(baseline, 'server', modules);

    expect(baseline.thresholds.server['src/modules/auth/**']).toEqual({
      statements: 75,
      branches: 60,
      functions: 70,
      lines: 80,
    });
    expect(baseline.thresholds.server['src/modules/old/**']).toBeUndefined();
    expect(
      baseline.thresholds.server['src/modules/**/schemas/**']
    ).toBeDefined();
    expect(baseline.thresholds.server.statements).toBe(42);
  });

  it('renders the module block with the expected markers', () => {
    const block = renderModuleThresholds(
      { auth: { statements: 1, branches: 2, functions: 3, lines: 4 } },
      '          '
    );
    expect(block.split('\n')[0]).toBe(
      '        // coverage-module-floors:start'
    );
    expect(block.split('\n').at(-1)).toBe(
      '        // coverage-module-floors:end'
    );
  });
});
