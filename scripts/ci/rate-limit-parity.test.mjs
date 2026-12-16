import { describe, expect, it } from 'vitest';
import { compareRateLimitParity } from './rate-limit-parity.mjs';

const config = (overrides = {}) => ({
  loginLimiter: {
    windowMs: 900000,
    max: 5,
    skipSuccessfulRequests: true,
    ...overrides.loginLimiter,
  },
  refreshTokenLimiter: {
    windowMs: 900000,
    max: 10,
    skipSuccessfulRequests: false,
    ...overrides.refreshTokenLimiter,
  },
  changePasswordLimiter: {
    windowMs: 3600000,
    max: 3,
    skipSuccessfulRequests: true,
    ...overrides.changePasswordLimiter,
  },
  forgotPasswordLimiter: {
    windowMs: 3600000,
    max: 3,
    skipSuccessfulRequests: false,
    ...overrides.forgotPasswordLimiter,
  },
  // Knobs globales: deben ignorarse (van después de verifyToken).
  RATE_LIMIT_GLOBAL_MAX: overrides.RATE_LIMIT_GLOBAL_MAX,
});

describe('compareRateLimitParity', () => {
  it('passes when auth-specific limiters match and ignores global knobs', () => {
    const staging = JSON.stringify(config({ RATE_LIMIT_GLOBAL_MAX: 3000 }));
    const prod = JSON.stringify(config({ RATE_LIMIT_GLOBAL_MAX: 9999 }));
    const result = compareRateLimitParity({
      stagingRaw: staging,
      prodRaw: prod,
    });
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('fails closed when any auth-specific limiter differs', () => {
    const result = compareRateLimitParity({
      stagingRaw: JSON.stringify(config()),
      prodRaw: JSON.stringify(config({ loginLimiter: { max: 10 } })),
    });
    expect(result.ok).toBe(false);
    expect(result.differences.join(' ')).toContain('loginLimiter.max');
    expect(result.errors.join(' ')).toContain('difiere');
  });

  it('fails closed when config is missing, invalid or incomplete', () => {
    expect(compareRateLimitParity({ stagingRaw: '', prodRaw: '{}' }).ok).toBe(
      false
    );
    expect(
      compareRateLimitParity({
        stagingRaw: 'not-json',
        prodRaw: JSON.stringify(config()),
      }).ok
    ).toBe(false);
    const missingLimiter = config();
    delete missingLimiter.loginLimiter;
    expect(
      compareRateLimitParity({
        stagingRaw: JSON.stringify(missingLimiter),
        prodRaw: JSON.stringify(config()),
      }).errors.join(' ')
    ).toContain('loginLimiter');
  });
});
