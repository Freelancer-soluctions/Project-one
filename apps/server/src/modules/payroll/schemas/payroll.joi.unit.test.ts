import { describe, it, expect } from 'vitest';
import {
  payrollCreateSchema,
  payrollStatusSchema,
  payrollUpdateSchema,
} from './payroll.joi.js';

const base = {
  employeeId: 1,
  month: 2,
  year: 2026,
  baseSalary: 3000,
  deductions: 0,
};

describe('payrollCreateSchema — total calculado por el servidor (RN-ST-006)', () => {
  it('accepts a body without totalPayment', () => {
    expect(
      payrollCreateSchema.validate({ ...base, extraHours: 0 }).error
    ).toBeUndefined();
  });

  it('accepts an extraHours-less body (required only for HOURLY, checked in the service)', () => {
    expect(payrollCreateSchema.validate(base).error).toBeUndefined();
  });

  it('still accepts a client totalPayment (it is ignored, not rejected)', () => {
    expect(
      payrollCreateSchema.validate({ ...base, extraHours: 0, totalPayment: 1 })
        .error
    ).toBeUndefined();
  });
});

describe('payroll Joi — bonos, desglose y estado (RN-PP-003/004/007)', () => {
  const body = { ...base, extraHours: 0 };

  it('accepts bonuses and the breakdown when deductions equal their sum', () => {
    expect(
      payrollCreateSchema.validate({
        ...body,
        deductions: 50,
        bonuses: 100,
        imss: 30,
        isr: 20,
      }).error
    ).toBeUndefined();
  });

  it('rejects a breakdown whose sum differs from deductions (RN-PP-007, 400)', () => {
    expect(
      payrollCreateSchema.validate({
        ...body,
        deductions: 100,
        imss: 30,
        isr: 20,
      }).error
    ).toBeDefined();
  });

  it('rejects a negative bonus', () => {
    expect(
      payrollCreateSchema.validate({ ...body, bonuses: -1 }).error
    ).toBeDefined();
  });

  it('payrollStatusSchema accepts the three statuses and rejects anything else', () => {
    for (const paymentStatus of ['DRAFT', 'PAID', 'CANCELLED']) {
      expect(
        payrollStatusSchema.validate({ paymentStatus }).error
      ).toBeUndefined();
    }
    expect(
      payrollStatusSchema.validate({ paymentStatus: 'REFUNDED' }).error
    ).toBeDefined();
  });

  it('the update schema rejects paymentStatus (only the status endpoint may change it)', () => {
    expect(
      payrollUpdateSchema.validate({ paymentStatus: 'PAID' }).error
    ).toBeDefined();
    expect(
      payrollUpdateSchema.validate({ paymentDate: '2026-01-01' }).error
    ).toBeDefined();
  });
});
