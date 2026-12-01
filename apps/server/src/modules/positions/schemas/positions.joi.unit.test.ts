import { describe, expect, it } from 'vitest';
import { positionUpdateSchema } from './positions.joi.js';

describe('positionUpdateSchema', () => {
  it('rejects an empty update body', () => {
    expect(positionUpdateSchema.validate({}).error).toBeDefined();
  });

  it('accepts partial updates, including deactivating a position', () => {
    expect(
      positionUpdateSchema.validate({ name: 'Gerente' }).error
    ).toBeUndefined();
    expect(
      positionUpdateSchema.validate({ active: false }).error
    ).toBeUndefined();
  });
});
