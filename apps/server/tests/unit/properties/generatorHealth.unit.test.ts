import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { assertBalancedGenerator } from './generatorHealth.js';

describe('generatorHealth guard', () => {
  it('passes when the generator produces a balanced accepted/rejected split', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const distribution = await assertBalancedGenerator({
        arbitrary: fc.boolean(),
        classify: (value) => (value ? 'accepted' : 'rejected'),
        label: 'boolean split',
      });
      expect(Object.keys(distribution).sort()).toEqual([
        'accepted',
        'rejected',
      ]);
    } finally {
      log.mockRestore();
    }
  });

  it('fails with the actual distribution when the generator collapses', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      await expect(
        assertBalancedGenerator({
          arbitrary: fc.constant('only-one'),
          classify: () => 'accepted',
          label: 'collapsed',
        })
      ).rejects.toThrow(/collapse[\s\S]*distribution=\{"accepted":1\}/);
    } finally {
      log.mockRestore();
    }
  });
});
