import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, 'shard-plan.mjs');

describe('shard-plan', () => {
  it('computes min(maxShards, ceil(selected/perShardBudget))', () => {
    const r = spawnSync(
      process.execPath,
      [SCRIPT, '--selected=10', '--maxShards=4', '--perShardBudget=3'],
      { encoding: 'utf8' }
    );
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe('4');
  });
  it('returns at least 1', () => {
    const r = spawnSync(
      process.execPath,
      [SCRIPT, '--selected=0', '--maxShards=4', '--perShardBudget=3'],
      { encoding: 'utf8' }
    );
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe('1');
  });
});
