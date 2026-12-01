import { describe, it, expect } from 'vitest';
import { assertDeductionBreakdown } from './breakdown.js';

describe('desglose de deducciones (RN-PP-007)', () => {
  it('rejects deductions=100 when imss+isr=50 (400)', () => {
    expect(() =>
      assertDeductionBreakdown({ deductions: 100, imss: 30, isr: 20 })
    ).toThrow(/sum of the breakdown/);
  });

  it('accepts deductions equal to the breakdown sum', () => {
    expect(() =>
      assertDeductionBreakdown({ deductions: 50, imss: 30, isr: 20 })
    ).not.toThrow();
  });

  it('counts missing breakdown fields as 0', () => {
    expect(() =>
      assertDeductionBreakdown({ deductions: 25, infonavit: 25 })
    ).not.toThrow();
  });

  it('does not enforce anything when no breakdown field is provided (backward compatible)', () => {
    expect(() => assertDeductionBreakdown({ deductions: 999 })).not.toThrow();
  });

  it('tolerates float rounding of the cents', () => {
    expect(() =>
      assertDeductionBreakdown({ deductions: 0.3, imss: 0.1, isr: 0.2 })
    ).not.toThrow();
  });

  it('returns 400 with a ClientError', () => {
    /* eslint-disable vitest/no-conditional-expect */
    try {
      assertDeductionBreakdown({ deductions: 100, imss: 1 });
      expect.unreachable();
    } catch (e) {
      expect((e as { statusCode: number }).statusCode).toBe(400);
    }
    /* eslint-enable vitest/no-conditional-expect */
  });
});
