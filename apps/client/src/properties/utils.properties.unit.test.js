import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';

import { pickDirty } from '@/utils/pickDirty';
import { cn } from '@/lib/utils';
import { generateRandomBarcode } from '@/modules/products/utils/barcode';
import { currencyFormatter } from '@/modules/products/utils/currencyFormat';
import { getUserFromToken } from '@/utils/jwt-decode';

describe('pickDirty properties', () => {
  it('returns {} when dirtyFields is invalid', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(
          fc.constant(null),
          fc.constant(undefined),
          fc.integer(),
          fc.string(),
          fc.boolean()
        ),
        (df) => {
          expect(pickDirty({ a: 1 }, df)).toEqual({});
        }
      )
    );
  });

  it('returns {} when data is invalid', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(
          fc.constant(null),
          fc.constant(undefined),
          fc.integer(),
          fc.string(),
          fc.boolean()
        ),
        (data) => {
          expect(pickDirty(data, { a: true })).toEqual({});
        }
      )
    );
  });

  it('only includes dirty keys', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({ a: fc.integer(), b: fc.integer(), c: fc.integer() }),
        (data) => {
          const dirty = { a: true };
          const out = pickDirty(data, dirty);
          expect(Object.keys(out)).toEqual(['a']);
          expect(out.a).toBe(data.a);
        }
      )
    );
  });

  it('recurses into nested dirty objects', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer(), (v) => {
        const data = { status: { id: v, code: 'TODO' } };
        const dirty = { status: { id: true } };
        expect(pickDirty(data, dirty)).toEqual({ status: { id: v } });
      })
    );
  });

  it('array dirty => whole data[key]', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.integer(), { maxLength: 5 }), (arr) => {
        const data = { items: arr };
        const dirty = { items: [true] };
        expect(pickDirty(data, dirty)).toEqual({ items: arr });
      })
    );
  });
});

describe('cn properties', () => {
  it('is deterministic', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.string(), { maxLength: 5 }), (inputs) => {
        expect(cn(...inputs)).toBe(cn(...inputs));
      })
    );
  });

  it('twMerge idempotency', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.string(), { maxLength: 5 }), (inputs) => {
        const once = cn(...inputs);
        expect(cn(once)).toBe(once);
      })
    );
  });
});

describe('generateRandomBarcode properties', () => {
  it('has exact length', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 20 }), (len) => {
        expect(generateRandomBarcode(len).length).toBe(len);
      })
    );
  });

  it('uses a default length of 10', () => {
    expect(generateRandomBarcode().length).toBe(10);
  });

  it('only digits', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 1, max: 20 }), (len) => {
        expect(generateRandomBarcode(len)).toMatch(/^\d+$/);
      })
    );
  });

  it('pads with leading zeros', () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      expect(generateRandomBarcode(10)).toBe('0000000000');
      expect(generateRandomBarcode(1)).toBe('0');
    } finally {
      spy.mockRestore();
    }
  });
});

describe('currencyFormat MXN properties', () => {
  const amountArb = fc.double({
    min: -1_000_000_000,
    max: 1_000_000_000,
    noNaN: true,
    noDefaultInfinity: true,
  });

  it('uses MXN and always renders two decimal digits', async () => {
    expect(currencyFormatter.resolvedOptions().currency).toBe('MXN');
    await fc.assert(
      fc.asyncProperty(amountArb, (amount) => {
        expect(currencyFormatter.format(amount)).toMatch(/\.\d{2}$/);
      })
    );
  });

  it('formats 12.5 as 12.50', () => {
    expect(currencyFormatter.format(12.5)).toContain('12.50');
  });
});

describe('getUserFromToken properties', () => {
  it('returns null when no token', () => {
    sessionStorage.removeItem('accessToken');
    expect(getUserFromToken()).toBeNull();
  });

  it('invalid token returns an error object (not null)', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ maxLength: 40 }).map((value) => `invalid-${value}`),
        (token) => {
          try {
            sessionStorage.setItem('accessToken', token);
            const result = getUserFromToken();
            expect(result).toBeInstanceOf(Error);
          } finally {
            sessionStorage.removeItem('accessToken');
          }
        }
      )
    );
  });
});
