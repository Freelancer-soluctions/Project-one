import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  stockCreateSchema,
  stockUpdateSchema,
} from '../../../src/modules/stock/schemas/stock.joi.js';
import { attendanceCreateSchema } from '../../../src/modules/attendance/schemas/attendance.joi.js';
import { assertBalancedGenerator } from './generatorHealth.js';

describe('Joi schema properties', () => {
  it('stockCreateSchema accepts generated valid values', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          quantity: fc.integer({ min: 0 }),
          minimum: fc.integer({ min: 0 }),
          maximum: fc.option(fc.integer({ min: 0 }), { nil: null }),
          lot: fc.option(fc.string({ maxLength: 50 }), { nil: '' }),
          unitMeasure: fc.oneof(
            fc.constant('PIECES'),
            fc.constant('KILOGRAMS'),
            fc.constant('LITERS'),
            fc.constant('METERS')
          ),
          expirationDate: fc.option(
            fc
              .integer({ min: 0, max: 4102444800000 })
              .map((ts) => new Date(ts)),
            { nil: null }
          ),
          productId: fc.integer({ min: 1, max: 100000 }),
          warehouseId: fc.integer({ min: 1, max: 100000 }),
        }),
        (cand): boolean => {
          const { value } = stockCreateSchema.validate(cand, {
            convert: true,
            stripUnknown: true,
          });
          expect(stockCreateSchema.validate(value).error).toBeUndefined();

          return true;
        }
      )
    );
  });

  it('stockUpdateSchema accepts generated valid values', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          quantity: fc.option(fc.integer({ min: 0 }), { nil: undefined }),
          minimum: fc.option(fc.integer({ min: 0 }), { nil: undefined }),
          maximum: fc.option(fc.integer({ min: 0 }), { nil: null }),
          lot: fc.option(fc.string({ maxLength: 50 }), { nil: '' }),
          unitMeasure: fc.oneof(
            fc.constant('PIECES'),
            fc.constant('KILOGRAMS'),
            fc.constant('LITERS'),
            fc.constant('METERS')
          ),
          expirationDate: fc.option(
            fc
              .integer({ min: 0, max: 4102444800000 })
              .map((ts) => new Date(ts)),
            { nil: null }
          ),
          productId: fc.option(fc.integer({ min: 1, max: 100000 }), {
            nil: undefined,
          }),
          warehouseId: fc.option(fc.integer({ min: 1, max: 100000 }), {
            nil: undefined,
          }),
        }),
        (cand): boolean => {
          const filtered = Object.fromEntries(
            Object.entries(cand).filter(([, v]) => v !== undefined)
          );
          if (Object.keys(filtered).length === 0) {
            // Skip empty objects since stockUpdateSchema requires min(1)
            return true;
          }
          const { value } = stockUpdateSchema.validate(cand, {
            convert: true,
            stripUnknown: true,
          });
          expect(stockUpdateSchema.validate(value).error).toBeUndefined();

          return true;
        }
      )
    );
  });

  it('attendanceCreateSchema accepts generated valid values', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          employeeId: fc.integer({ min: 1, max: 100000 }),
          date: fc.date({
            min: new Date(0),
            max: new Date('2100-01-01'),
            noInvalidDate: true,
          }),
          entryTime: fc.string({ minLength: 1, maxLength: 5 }),
          exitTime: fc.string({ minLength: 1, maxLength: 5 }),
          workedHours: fc.float({
            min: Math.fround(0.01),
            max: Math.fround(1000),
            noNaN: true,
          }),
        }),
        (cand) => {
          const { value } = attendanceCreateSchema.validate(cand, {
            convert: true,
            stripUnknown: true,
          });
          expect(attendanceCreateSchema.validate(value).error).toBeUndefined();
        }
      )
    );
  });
});

describe('Joi schema generator health', () => {
  it('keeps a balanced split between accepted and rejected stock inputs', async () => {
    const stockInputArb = fc.record({
      quantity: fc.oneof(
        fc.integer({ min: 0, max: 1000 }),
        fc.integer({ min: -1000, max: -1 })
      ),
      minimum: fc.integer({ min: 0, max: 1000 }),
      maximum: fc.option(fc.integer({ min: 0, max: 1000 }), { nil: null }),
      lot: fc.option(fc.string({ maxLength: 50 }), { nil: '' }),
      unitMeasure: fc.constantFrom('PIECES', 'KILOGRAMS', 'LITERS', 'METERS'),
      expirationDate: fc.option(
        fc.integer({ min: 0, max: 4102444800000 }).map((ts) => new Date(ts)),
        { nil: null }
      ),
      productId: fc.integer({ min: 1, max: 100000 }),
      warehouseId: fc.integer({ min: 1, max: 100000 }),
    });
    const distribution = await assertBalancedGenerator({
      arbitrary: stockInputArb,
      classify: (candidate) =>
        stockCreateSchema.validate(candidate, {
          convert: true,
          stripUnknown: true,
        }).error
          ? 'rejected'
          : 'accepted',
      label: 'Joi stockCreateSchema',
    });
    expect(Object.keys(distribution).sort()).toEqual(['accepted', 'rejected']);
  });
});

describe('Joi schema negative properties', () => {
  it('stockCreateSchema rejects negative quantity', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ max: -1 }), (q: number) => {
        const { error } = stockCreateSchema.validate(
          {
            quantity: q,
            minimum: 0,
            unitMeasure: 'PIECES',
            productId: 1,
            warehouseId: 1,
          },
          { convert: true, stripUnknown: true }
        );
        expect(error).toBeDefined();
      })
    );
  });

  it('attendanceCreateSchema rejects invalid type', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc
          .string()
          .filter((s: string) => !['CHECK_IN', 'CHECK_OUT'].includes(s)),
        (t: string) => {
          const { error } = attendanceCreateSchema.validate(
            { type: t, employeeId: 1 },
            { convert: true, stripUnknown: true }
          );
          expect(error).toBeDefined();
        }
      )
    );
  });
});
