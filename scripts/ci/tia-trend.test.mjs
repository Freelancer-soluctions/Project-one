import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, 'tia-trend.mjs');

describe('tia-trend', () => {
  it('append writes a jsonl line', () => {
    const tmp = path.join(process.cwd(), 'reports', 'tia-trend-test.jsonl');
    try {
      require('node:fs').unlinkSync(tmp);
    } catch {
      /* ignore */
    }
    const r = spawnSync(
      process.execPath,
      [
        SCRIPT,
        '--append',
        `--file=reports/tia-trend-test.jsonl`,
        '--selected=3',
        '--total=10',
        '--duration=100',
      ],
      { encoding: 'utf8' }
    );
    expect(r.status).toBe(0);
    const fs = require('node:fs');
    const content = fs.readFileSync(tmp, 'utf8');
    expect(content).toContain('"ratio":0.3');
    fs.unlinkSync(tmp);
  });
});
