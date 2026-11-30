import { describe, it, expect } from 'vitest';
import {
  employeeCreateSchema,
  employeeUpdateSchema,
  employeeFiltersSchema,
  employeeLinkUserSchema,
  employeeCreateAccountSchema,
} from './employees.joi.js';

const base = {
  name: 'Ana',
  lastName: 'Lee',
  dni: '12345678',
  email: 'ana@example.com',
  startDate: '2026-01-01',
  positionId: 1,
  departmentId: 1,
  salary: 1000,
};

describe('employee salaryType (RN-ST-001, RN-ST-002)', () => {
  it('create accepts MONTHLY, HOURLY and PER_PROJECT', () => {
    for (const salaryType of ['MONTHLY', 'HOURLY', 'PER_PROJECT']) {
      expect(
        employeeCreateSchema.validate({ ...base, salaryType }).error
      ).toBeUndefined();
    }
  });

  it('create without salaryType is valid (defaults to MONTHLY in the database)', () => {
    expect(employeeCreateSchema.validate(base).error).toBeUndefined();
  });

  it('create rejects an invalid salaryType with 400', () => {
    expect(
      employeeCreateSchema.validate({ ...base, salaryType: 'WEEKLY' }).error
    ).toBeDefined();
  });

  it('update accepts a salaryType change and rejects an invalid one', () => {
    expect(
      employeeUpdateSchema.validate({ salaryType: 'HOURLY' }).error
    ).toBeUndefined();
    expect(
      employeeUpdateSchema.validate({ salaryType: 'WEEKLY' }).error
    ).toBeDefined();
  });
});

describe('employee hasAccount filter (employee-user-linkage)', () => {
  it('coerces the query string to a boolean', () => {
    const linked = employeeFiltersSchema.validate({ hasAccount: 'true' });
    expect(linked.error).toBeUndefined();
    expect(linked.value.hasAccount).toBe(true);

    const unlinked = employeeFiltersSchema.validate({ hasAccount: 'false' });
    expect(unlinked.value.hasAccount).toBe(false);
  });

  it('rejects a non-boolean value', () => {
    expect(
      employeeFiltersSchema.validate({ hasAccount: 'maybe' }).error
    ).toBeDefined();
  });
});

describe('employee-user-linkage bodies (RN-EU-001/009)', () => {
  it('link requires a positive integer userId', () => {
    expect(
      employeeLinkUserSchema.validate({ userId: 3 }).error
    ).toBeUndefined();
    expect(employeeLinkUserSchema.validate({}).error).toBeDefined();
    expect(employeeLinkUserSchema.validate({ userId: 0 }).error).toBeDefined();
  });

  it('create-account requires an 8+ char password and a roleId', () => {
    expect(
      employeeCreateAccountSchema.validate({
        password: 'Str0ngPass!123', // gitleaks:allow
        roleId: 2,
      }).error
    ).toBeUndefined();
    expect(
      employeeCreateAccountSchema.validate({ password: 'short', roleId: 2 })
        .error
    ).toBeDefined();
    expect(
      employeeCreateAccountSchema.validate({ password: 'Str0ngPass!123' }).error // gitleaks:allow
    ).toBeDefined();
  });
});
