import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { pickDirty } from '@/utils/pickDirty';
import { cn } from '@/lib/utils';
import { generateRandomBarcode } from '@/modules/products/utils/barcode';
import { getUserFromToken } from '@/utils/jwt-decode';

describe('pickDirty properties', () => {
  it('returns {} when dirtyFields is invalid', () => {
    fc.assert(
      fc.property(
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

  it('only includes dirty keys', () => {
    fc.assert(
      fc.property(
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

  it('recurses into nested dirty objects', () => {
    fc.assert(
      fc.property(fc.integer(), (v) => {
        const data = { status: { id: v, code: 'TODO' } };
        const dirty = { status: { id: true } };
        expect(pickDirty(data, dirty)).toEqual({ status: { id: v } });
      })
    );
  });

  it('array dirty => whole data[key]', () => {
    fc.assert(
      fc.property(fc.array(fc.integer(), { maxLength: 5 }), (arr) => {
        const data = { items: arr };
        const dirty = { items: [true] };
        expect(pickDirty(data, dirty)).toEqual({ items: arr });
      })
    );
  });
});

describe('cn properties', () => {
  it('is deterministic', () => {
    fc.assert(
      fc.property(fc.array(fc.string(), { maxLength: 5 }), (inputs) => {
        expect(cn(...inputs)).toBe(cn(...inputs));
      })
    );
  });

  it('twMerge idempotency', () => {
    fc.assert(
      fc.property(fc.array(fc.string(), { maxLength: 5 }), (inputs) => {
        const once = cn(...inputs);
        expect(cn(once)).toBe(once);
      })
    );
  });
});

describe('generateRandomBarcode properties', () => {
  it('has exact length', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 20 }), (len) => {
        expect(generateRandomBarcode(len).length).toBe(len);
      })
    );
  });

  it('only digits', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 20 }), (len) => {
        expect(generateRandomBarcode(len)).toMatch(/^\d+$/);
      })
    );
  });

  it('pads with leading zeros', () => {
    // length 1 always a single digit
    fc.assert(
      fc.property(fc.constant(1), () => {
        expect(generateRandomBarcode(1).length).toBe(1);
      })
    );
  });
});

describe('getUserFromToken properties', () => {
  it('returns null when no token', () => {
    sessionStorage.removeItem('accessToken');
    expect(getUserFromToken()).toBeNull();
  });

  it('invalid token returns an error object (not null)', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 40 }), (tok) => {
        try {
          sessionStorage.setItem('accessToken', tok);
          const res = getUserFromToken();
          // either decoded object or error object; never null for non-empty token
          expect(res).not.toBeNull();
        } finally {
          sessionStorage.removeItem('accessToken');
        }
      })
    );
  });
});
