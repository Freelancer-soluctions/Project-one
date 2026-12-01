import { describe, it, expect } from 'vitest';
import { computePayrollTotal, computeNetPayment } from './compute.js';

describe('computePayrollTotal (RN-ST-003, RN-ST-004)', () => {
  it('MONTHLY = baseSalary + extraHours - deductions', () => {
    expect(
      computePayrollTotal({
        salaryType: 'MONTHLY',
        baseSalary: 3000,
        extraHours: 100,
        deductions: 200,
      })
    ).toBe(2900);
  });

  it('HOURLY = baseSalary (rate) × extraHours - deductions', () => {
    expect(
      computePayrollTotal({
        salaryType: 'HOURLY',
        baseSalary: 5,
        extraHours: 10,
        deductions: 0,
      })
    ).toBe(50);
    expect(
      computePayrollTotal({
        salaryType: 'HOURLY',
        baseSalary: 5,
        extraHours: 10,
        deductions: 5,
      })
    ).toBe(45);
  });

  it('PER_PROJECT = baseSalary - deductions, ignoring extraHours', () => {
    expect(
      computePayrollTotal({
        salaryType: 'PER_PROJECT',
        baseSalary: 1500,
        extraHours: 40,
        deductions: 100,
      })
    ).toBe(1400);
  });

  it('never returns a negative total', () => {
    expect(
      computePayrollTotal({
        salaryType: 'HOURLY',
        baseSalary: 5,
        extraHours: 0,
        deductions: 20,
      })
    ).toBe(0);
  });

  it('rounds to 2 decimals', () => {
    expect(
      computePayrollTotal({
        salaryType: 'HOURLY',
        baseSalary: 5.333,
        extraHours: 3,
        deductions: 0,
      })
    ).toBe(16);
  });
});

describe('computeNetPayment — descuento por permisos no remunerados', () => {
  const feb = [
    {
      startDate: new Date('2026-02-01T00:00:00Z'),
      endDate: new Date('2026-02-03T00:00:00Z'),
    },
  ];

  it('MONTHLY subtracts the unpaid leave (baseSalary/30 per day)', () => {
    const r = computeNetPayment({
      salaryType: 'MONTHLY',
      baseSalary: 3000,
      extraHours: 0,
      deductions: 0,
      period: '2026-02',
      leaves: feb,
    });
    expect(r).toEqual({ totalPayment: 2700, leaveDeduction: 300 });
  });

  it('HOURLY and PER_PROJECT do not apply the daily-rate leave deduction (decisión v1)', () => {
    const hourly = computeNetPayment({
      salaryType: 'HOURLY',
      baseSalary: 5,
      extraHours: 10,
      deductions: 0,
      period: '2026-02',
      leaves: feb,
    });
    expect(hourly).toEqual({ totalPayment: 50, leaveDeduction: 0 });

    const project = computeNetPayment({
      salaryType: 'PER_PROJECT',
      baseSalary: 1500,
      extraHours: 0,
      deductions: 0,
      period: '2026-02',
      leaves: feb,
    });
    expect(project).toEqual({ totalPayment: 1500, leaveDeduction: 0 });
  });
});

describe('bonos (RN-PP-003)', () => {
  it('MONTHLY adds bonuses to the gross before deductions', () => {
    expect(
      computePayrollTotal({
        salaryType: 'MONTHLY',
        baseSalary: 3000,
        extraHours: 0,
        deductions: 0,
        bonuses: 500,
      })
    ).toBe(3500);
  });

  it('HOURLY adds bonuses after the rate × hours product', () => {
    expect(
      computePayrollTotal({
        salaryType: 'HOURLY',
        baseSalary: 5,
        extraHours: 10,
        deductions: 0,
        bonuses: 20,
      })
    ).toBe(70);
  });

  it('bonuses default to 0 when omitted', () => {
    expect(
      computePayrollTotal({
        salaryType: 'PER_PROJECT',
        baseSalary: 1500,
        extraHours: 0,
        deductions: 0,
      })
    ).toBe(1500);
  });
});
