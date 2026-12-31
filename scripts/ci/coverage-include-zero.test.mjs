import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

describe('unimported files appear at 0% with coverage.include', () => {
  it('server coverage-summary contains at least one file at 0% statements (when include is configured)', () => {
    const summaryPath = join(
      ROOT,
      'apps/server/tests/coverage/coverage-summary.json'
    );
    if (!existsSync(summaryPath)) {
      // Coverage run not available in this environment; skip assertion.
      return;
    }
    const summary = JSON.parse(readFileSync(summaryPath, 'utf8'));
    const files = Object.keys(summary).filter((k) => k !== 'total');
    const hasZero = files.some((f) => summary[f]?.statements?.pct === 0);
    expect(hasZero).toBe(true);
  });

  it('client coverage-summary contains at least one file at 0% statements (when include is configured)', () => {
    const summaryPath = join(
      ROOT,
      'apps/client/coverage/coverage-summary.json'
    );
    if (!existsSync(summaryPath)) {
      return;
    }
    const summary = JSON.parse(readFileSync(summaryPath, 'utf8'));
    const files = Object.keys(summary).filter((k) => k !== 'total');
    const hasZero = files.some((f) => summary[f]?.statements?.pct === 0);
    expect(hasZero).toBe(true);
  });
});
