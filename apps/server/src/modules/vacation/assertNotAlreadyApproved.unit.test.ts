import { describe, expect, it, vi } from 'vitest';

vi.mock('../../config/db.js', () => ({ prisma: {}, Prisma: {} }));

import { assertNotAlreadyApproved } from './dao.js';
import ClientError from '../../utils/responses&Errors/errors.js';

describe('assertNotAlreadyApproved', () => {
  it('throws 409 when re-approving an already approved vacation', () => {
    expect(() => assertNotAlreadyApproved('APPROVED', 'APPROVED')).toThrow(
      ClientError
    );
    let caught: unknown;
    try {
      assertNotAlreadyApproved('APPROVED', 'APPROVED');
    } catch (e) {
      caught = e;
    }
    expect((caught as { statusCode?: number } | undefined)?.statusCode).toBe(
      409
    );
  });

  it('does not throw for other transitions', () => {
    expect(() => assertNotAlreadyApproved('PENDING', 'APPROVED')).not.toThrow();
    expect(() =>
      assertNotAlreadyApproved('APPROVED', 'REJECTED')
    ).not.toThrow();
    expect(() => assertNotAlreadyApproved('PENDING', undefined)).not.toThrow();
  });
});
