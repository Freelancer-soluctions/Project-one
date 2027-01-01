import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  computeSnapshotCoverage,
  evaluateRatchet,
  formatCoverageReport,
  hasSnapshotAssertion,
  listUiTestFiles,
} from './snapshot-coverage.mjs';

const tmpDirs = [];
function makeWorkspace(files) {
  const root = mkdtempSync(join(tmpdir(), 'snapshot-coverage-'));
  tmpDirs.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const full = join(root, rel);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
  }
  return root;
}

afterEach(() => {
  for (const root of tmpDirs.splice(0))
    rmSync(root, { recursive: true, force: true });
});

describe('snapshot-coverage', () => {
  it('detects external, inline, file and table snapshot assertions', () => {
    expect(hasSnapshotAssertion('expect(el).toMatchSnapshot()')).toBe(true);
    expect(hasSnapshotAssertion('expect(el).toMatchInlineSnapshot(`x`)')).toBe(
      true
    );
    expect(hasSnapshotAssertion('await expect(el).toMatchFileSnapshot()')).toBe(
      true
    );
    expect(hasSnapshotAssertion('expect(el).toMatchTableSnapshot()')).toBe(
      true
    );
    expect(hasSnapshotAssertion('expect(el).toBeInTheDocument()')).toBe(false);
  });

  it('enumerates *.ui.test.jsx and excludes fixtures, mocks and tests dirs', () => {
    const root = makeWorkspace({
      'apps/client/src/a/Button.ui.test.jsx': '',
      'apps/client/src/a/__tests__/Ignored.ui.test.jsx': '',
      'apps/client/src/a/__fixtures__/Ignored.ui.test.jsx': '',
      'apps/client/src/a/__mocks__/Ignored.ui.test.jsx': '',
      'apps/client/src/a/Button.unit.test.jsx': '',
      'apps/client/src/b/Card.ui.test.jsx': '',
    });
    expect(listUiTestFiles({ root })).toEqual([
      'a/Button.ui.test.jsx',
      'b/Card.ui.test.jsx',
    ]);
  });

  it('excludes src/test utilities and ignores comment-only mentions', () => {
    const root = makeWorkspace({
      'apps/client/src/components/Button.ui.test.jsx':
        'expect(el).toMatchSnapshot();',
      'apps/client/src/test/matchers/Table.ui.test.jsx':
        'expect(el).toMatchTableSnapshot();',
      'apps/client/src/components/Card.ui.test.jsx':
        '// expect(el).toMatchSnapshot();\nexpect(el).toBeVisible();',
    });
    const result = computeSnapshotCoverage({ root });
    expect(result.total).toBe(2);
    expect(result.covered).toBe(1);
    expect(result.missingFiles).toEqual(['components/Card.ui.test.jsx']);
  });

  it('computes covered/total percentage and lists missing files', () => {
    const root = makeWorkspace({
      'apps/client/src/a/Button.ui.test.jsx':
        'expect(container.firstChild).toMatchInlineSnapshot();',
      'apps/client/src/b/Card.ui.test.jsx': 'expect(el).toMatchSnapshot();',
      'apps/client/src/c/Form.ui.test.jsx': 'expect(el).toBeVisible();',
    });
    const result = computeSnapshotCoverage({ root });
    expect(result.total).toBe(3);
    expect(result.covered).toBe(2);
    expect(result.percent).toBeCloseTo(66.666, 2);
    expect(result.missingFiles).toEqual(['c/Form.ui.test.jsx']);
  });

  it('passes when coverage is at or above the ratchet floor', () => {
    expect(evaluateRatchet({ percent: 93.5, floor: 93.5 }).pass).toBe(true);
    expect(evaluateRatchet({ percent: 95, floor: 93.5 }).pass).toBe(true);
  });

  it('fails with deficit when coverage falls below the ratchet floor', () => {
    const verdict = evaluateRatchet({ percent: 90, floor: 93.5 });
    expect(verdict.pass).toBe(false);
    expect(verdict.deficit).toBeCloseTo(3.5, 5);
  });

  it('formats a report with totals, floor and status', () => {
    const report = formatCoverageReport(
      {
        total: 10,
        covered: 9,
        percent: 90,
        missingFiles: ['a/Form.ui.test.jsx'],
        coveredFiles: [],
      },
      { pass: false, floor: 93.5, deficit: 3.5 }
    );
    expect(report).toContain('9** (90.00%)');
    expect(report).toContain('Ratchet floor: **93.50%**');
    expect(report).toContain('FAIL (déficit 3.50pp)');
    expect(report).toContain('a/Form.ui.test.jsx');
  });
});
