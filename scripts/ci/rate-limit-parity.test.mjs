import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  compareRateLimitParity,
  extractBurstLimit,
} from './rate-limit-parity.mjs';

const SCRIPT = fileURLToPath(
  new URL('./rate-limit-parity.mjs', import.meta.url)
);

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

  it('extracts the burst limit from loginLimiter.max as the single source', () => {
    const result = compareRateLimitParity({
      stagingRaw: JSON.stringify(config()),
      prodRaw: JSON.stringify(config()),
    });
    expect(result.config.loginLimiter.max).toBe(5);
    expect(extractBurstLimit(result.config)).toEqual({
      rateLimit: 5,
      loginLimiter: {
        windowMs: 900000,
        max: 5,
        skipSuccessfulRequests: true,
      },
    });
    expect(() => extractBurstLimit({ loginLimiter: { max: 0 } })).toThrow(
      /loginLimiter\.max/
    );
  });

  it('CLI --out writes the rateLimit file on success and fails closed on mismatch', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rate-limit-parity-'));
    const out = path.join(dir, 'parity.json');
    execFileSync(process.execPath, [SCRIPT, '--out', out], {
      env: {
        ...process.env,
        STAGING_RATE_LIMIT_CONFIG: JSON.stringify(config()),
        PROD_RATE_LIMIT_CONFIG: JSON.stringify(config()),
      },
      stdio: 'pipe',
    });
    expect(JSON.parse(fs.readFileSync(out, 'utf8'))).toMatchObject({
      version: 1,
      rateLimit: 5,
    });

    const mismatchOut = path.join(dir, 'mismatch.json');
    expect(() =>
      execFileSync(process.execPath, [SCRIPT, '--out', mismatchOut], {
        env: {
          ...process.env,
          STAGING_RATE_LIMIT_CONFIG: JSON.stringify(config()),
          PROD_RATE_LIMIT_CONFIG: JSON.stringify(
            config({ loginLimiter: { max: 10 } })
          ),
        },
        stdio: 'pipe',
      })
    ).toThrow(/Command failed/);
    expect(fs.existsSync(mismatchOut)).toBe(false);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
