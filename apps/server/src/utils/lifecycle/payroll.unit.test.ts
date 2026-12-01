import { describe, it, expect } from 'vitest';
import {
  assertValidPayrollTransition,
  PAYROLL_PAYMENT_STATUSES,
} from './payroll.js';

describe('transiciones de pago de nómina (RN-PP-001/002)', () => {
  it('lists the three payment statuses', () => {
    expect([...PAYROLL_PAYMENT_STATUSES]).toEqual([
      'DRAFT',
      'PAID',
      'CANCELLED',
    ]);
  });

  it('allows DRAFT → PAID and DRAFT → CANCELLED', () => {
    expect(() => assertValidPayrollTransition('DRAFT', 'PAID')).not.toThrow();
    expect(() =>
      assertValidPayrollTransition('DRAFT', 'CANCELLED')
    ).not.toThrow();
  });

  it('treats re-sending the current status as an idempotent no-op', () => {
    expect(() => assertValidPayrollTransition('PAID', 'PAID')).not.toThrow();
    expect(() =>
      assertValidPayrollTransition('CANCELLED', 'CANCELLED')
    ).not.toThrow();
  });

  it('rejects PAID → CANCELLED and CANCELLED → PAID with 400 (terminal)', () => {
    expect(() => assertValidPayrollTransition('PAID', 'CANCELLED')).toThrow(
      /Invalid payroll/
    );
    expect(() => assertValidPayrollTransition('CANCELLED', 'PAID')).toThrow(
      /Invalid payroll/
    );
  });

  it('rejects any return to DRAFT from PAID or CANCELLED', () => {
    expect(() => assertValidPayrollTransition('PAID', 'DRAFT')).toThrow(
      /Invalid payroll/
    );
    expect(() => assertValidPayrollTransition('CANCELLED', 'DRAFT')).toThrow(
      /Invalid payroll/
    );
  });

  it('throws a ClientError with status 400', () => {
    /* eslint-disable vitest/no-conditional-expect */
    try {
      assertValidPayrollTransition('PAID', 'CANCELLED');
      expect.unreachable();
    } catch (e) {
      expect((e as { statusCode: number }).statusCode).toBe(400);
    }
    /* eslint-enable vitest/no-conditional-expect */
  });
});
