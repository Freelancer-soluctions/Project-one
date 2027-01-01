import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, 'tia-miss-check.mjs');

describe('tia-miss-check', () => {
  it('reports misses=0 when all failed are selected', () => {
    const failed = path.join(process.cwd(), 'tmp-failed.txt');
    const selected = path.join(process.cwd(), 'tmp-selected.txt');
    fs.writeFileSync(failed, 'a.test.js\n');
    fs.writeFileSync(selected, 'a.test.js\n');
    const r = spawnSync(
      process.execPath,
      [SCRIPT, `--failed=${failed}`, `--selected=${selected}`],
      { encoding: 'utf8' }
    );
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('misses=0');
    fs.unlinkSync(failed);
    fs.unlinkSync(selected);
  });
  it('reports misses for unselected failures', () => {
    const failed = path.join(process.cwd(), 'tmp-failed2.txt');
    const selected = path.join(process.cwd(), 'tmp-selected2.txt');
    fs.writeFileSync(failed, 'a.test.js\nb.test.js\n');
    fs.writeFileSync(selected, 'a.test.js\n');
    const r = spawnSync(
      process.execPath,
      [SCRIPT, `--failed=${failed}`, `--selected=${selected}`],
      { encoding: 'utf8' }
    );
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('misses=1');
    fs.unlinkSync(failed);
    fs.unlinkSync(selected);
  });
});
