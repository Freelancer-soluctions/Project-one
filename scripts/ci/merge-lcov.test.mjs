import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('./merge-lcov.mjs', import.meta.url));

const tempDirs = [];

function tempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'merge-lcov-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('merge-lcov', () => {
  it('sums line and branch hits per file and recalculates totals', () => {
    const dir = tempDir();
    const unit = path.join(dir, 'unit.info');
    const integration = path.join(dir, 'integration.info');
    const out = path.join(dir, 'merged.info');

    fs.writeFileSync(
      unit,
      [
        'SF:src/a.js',
        'FN:1,foo',
        'FNDA:1,foo',
        'BRDA:0,0,3,1',
        'DA:1,1',
        'DA:2,0',
        'LF:2',
        'LH:1',
        'end_of_record',
        '',
      ].join('\n')
    );
    fs.writeFileSync(
      integration,
      [
        'SF:src/a.js',
        'FN:1,foo',
        'FNDA:2,foo',
        'BRDA:0,0,3,0',
        'DA:2,4',
        'DA:3,1',
        'LF:2',
        'LH:2',
        'end_of_record',
        '',
      ].join('\n')
    );

    execFileSync(process.execPath, [SCRIPT, '--out', out, unit, integration], {
      stdio: 'pipe',
    });
    const merged = fs.readFileSync(out, 'utf8');

    expect(merged).toContain('DA:1,1');
    expect(merged).toContain('DA:2,4');
    expect(merged).toContain('DA:3,1');
    expect(merged).toContain('BRDA:0,0,3,1');
    expect(merged).toContain('FNDA:3,foo');
    expect(merged).toContain('LF:3');
    expect(merged).toContain('LH:3');
  });

  it('fails closed when an input is missing', () => {
    const dir = tempDir();
    expect(() =>
      execFileSync(
        process.execPath,
        [
          SCRIPT,
          '--out',
          path.join(dir, 'merged.info'),
          path.join(dir, 'nope.info'),
        ],
        { stdio: 'pipe' }
      )
    ).toThrow();
  });
});
