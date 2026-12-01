import { describe, expect, it } from 'vitest';
import { PayrollSchema } from './schema';

const basePayroll = {
  employeeId: 1,
  month: 1,
  year: 2026,
  baseSalary: 5,
  deductions: 0,
};

describe('PayrollSchema — salaryType (RN-ST-003)', () => {
  it('accepts zero extraHours for an HOURLY employee', () => {
    const result = PayrollSchema.safeParse({
      ...basePayroll,
      salaryType: 'HOURLY',
      extraHours: 0,
    });

    expect(result.success).toBe(true);
  });

  it('rejects an HOURLY employee when extraHours is omitted', () => {
    const result = PayrollSchema.safeParse({
      ...basePayroll,
      salaryType: 'HOURLY',
    });

    expect(result.success).toBe(false);
  });

  it('accepts an empty display-only totalPayment', () => {
    const result = PayrollSchema.safeParse({
      ...basePayroll,
      salaryType: 'MONTHLY',
      totalPayment: '',
    });

    expect(result.success).toBe(true);
  });
});
