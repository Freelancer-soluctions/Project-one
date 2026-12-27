import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { assertBalancedGenerator } from './generatorHealth.js';

describe('generatorHealth guard', () => {
  it('passes when the generator produces a balanced accepted/rejected split', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const distribution = assertBalancedGenerator({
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

  it('fails with the actual distribution when the generator collapses', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      expect(() =>
        assertBalancedGenerator({
          arbitrary: fc.constant('only-one'),
          classify: () => 'accepted',
          label: 'collapsed',
        })
      ).toThrow(/collapse[\s\S]*distribution=\{"accepted":1\}/);
    } finally {
      log.mockRestore();
    }
  });
});
