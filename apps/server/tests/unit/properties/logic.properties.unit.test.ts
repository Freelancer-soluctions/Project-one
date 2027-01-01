import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { getSafePagination } from '../../../src/utils/pagination/pagination.js';
import { assertBalancedGenerator } from './generatorHealth.js';

describe('logic properties', () => {
  it('array sort is idempotent', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.integer()), (xs) => {
        const s1 = [...xs].sort((a, b) => a - b);
        const s2 = [...s1].sort((a, b) => a - b);
        expect(s2).toEqual(s1);
      })
    );
  });

  it('array sort produces non-decreasing sequence', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.integer()), (xs) => {
        const s = [...xs].sort((a, b) => a - b);
        for (let i = 1; i < s.length; i++) {
          expect(s[i - 1] as number).toBeLessThanOrEqual(s[i] as number);
        }
      })
    );
  });

  it('getSafePagination: take <= MAX (100) and skip >= 0', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.option(fc.integer()),
        fc.option(fc.integer()),
        (page, limit) => {
          const { take, skip } = getSafePagination({ page, limit });
          expect(take).toBeGreaterThan(0);
          expect(take).toBeLessThanOrEqual(100);
          expect(skip).toBeGreaterThanOrEqual(0);
          expect(Number.isInteger(skip)).toBe(true);
        }
      ),
      // Regresiones fijadas (change `pbt-hardening`, tarea 6.5): `limit: 0`
      // cae al DEFAULT_QUERY_LIMIT (nunca `take: 0`, que devolvería listas
      // vacías sin error) y `limit` desbordado se recorta a MAX.
      {
        examples: [
          [1, 0],
          [1, 100_000],
          [-5, -1],
          [null, null],
        ],
      }
    );
  });

  it('getSafePagination: page 1 skip is 0', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 100 }), (limit) => {
        const { skip } = getSafePagination({ page: 1, limit });
        expect(skip).toBe(0);
      })
    );
  });

  it('keeps a balanced split between in-range and normalized pagination inputs', async () => {
    const inRange = fc.record({
      page: fc.integer({ min: 1, max: 100 }),
      limit: fc.integer({ min: 1, max: 100 }),
    });
    const outOfRange = fc.record({
      page: fc.oneof(
        fc.constant(0),
        fc.constant(-1),
        fc.constant(null),
        fc.constant(undefined),
        fc.integer({ min: 101, max: 100000 })
      ),
      limit: fc.oneof(
        fc.constant(0),
        fc.constant(-5),
        fc.constant(null),
        fc.constant(undefined),
        fc.integer({ min: 101, max: 100000 })
      ),
    });
    const distribution = await assertBalancedGenerator({
      arbitrary: fc.oneof(inRange, outOfRange),
      classify: ({ page, limit }) =>
        Number.isInteger(page) &&
        (page as number) >= 1 &&
        Number.isInteger(limit) &&
        (limit as number) >= 1 &&
        (limit as number) <= 100
          ? 'accepted'
          : 'rejected',
      label: 'getSafePagination inputs',
    });
    expect(Object.keys(distribution).sort()).toEqual(['accepted', 'rejected']);
  });
});
