import { describe, it, expect, beforeEach } from 'vitest';
import jwt from 'jsonwebtoken';
import { issueSseTicket, verifySseTicket } from './auth.js';

describe('SSE auth – short-lived tickets (Unit)', () => {
  beforeEach(() => {
    process.env['SECRETKEY'] = process.env['SECRETKEY'] || 'test-secret';
  });

  it('issues a ticket that verifies back to the userId', () => {
    const ticket = issueSseTicket(7);
    expect(typeof ticket).toBe('string');
    expect(verifySseTicket(ticket)).toBe(7);
  });

  it('rejects missing, malformed or wrong-purpose tickets', () => {
    expect(verifySseTicket(undefined)).toBeNull();
    expect(verifySseTicket('')).toBeNull();
    expect(verifySseTicket('not-a-jwt')).toBeNull();

    const wrongAudience = jwt.sign(
      { userId: 7, purpose: 'sse' },
      process.env['SECRETKEY'] as string,
      {
        algorithm: 'HS256',
        issuer: 'mi-api',
        audience: 'mi-front',
        expiresIn: 60,
      }
    );
    expect(verifySseTicket(wrongAudience)).toBeNull();

    const wrongPurpose = jwt.sign(
      { userId: 7, purpose: 'other' },
      process.env['SECRETKEY'] as string,
      {
        algorithm: 'HS256',
        issuer: 'mi-api',
        audience: 'mi-sse',
        expiresIn: 60,
      }
    );
    expect(verifySseTicket(wrongPurpose)).toBeNull();
  });

  it('rejects expired tickets', () => {
    const expired = jwt.sign(
      { userId: 7, purpose: 'sse' },
      process.env['SECRETKEY'] as string,
      {
        algorithm: 'HS256',
        issuer: 'mi-api',
        audience: 'mi-sse',
        expiresIn: -1,
      }
    );
    expect(verifySseTicket(expired)).toBeNull();
  });
});
