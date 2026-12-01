import { describe, expect, it } from 'vitest';
import { departmentUpdateSchema } from './departments.joi.js';

describe('departmentUpdateSchema', () => {
  it('rejects an empty update body', () => {
    expect(departmentUpdateSchema.validate({}).error).toBeDefined();
  });

  it('accepts partial updates, including deactivating a department', () => {
    expect(
      departmentUpdateSchema.validate({ name: 'Finanzas' }).error
    ).toBeUndefined();
    expect(
      departmentUpdateSchema.validate({ active: false }).error
    ).toBeUndefined();
  });
});
