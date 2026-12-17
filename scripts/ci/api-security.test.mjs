import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildJunit,
  extractAccessToken,
  runAuthzSuite,
  validateAuthzTargets,
} from '../../e2e/security/authz-ab.mjs';

const matrix = JSON.parse(
  readFileSync(
    new URL('../../e2e/security/authz-matrix.json', import.meta.url),
    'utf8'
  )
).cases;

const burstScript = readFileSync(
  new URL('../../e2e/security/rate-limit-burst.js', import.meta.url),
  'utf8'
);

const response = (status, body = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

const makeFetch =
  ({ bUsersStatus = 403 } = {}) =>
  async (url, options = {}) => {
    if (url.endsWith('/api/v1/auth/signin')) {
      const body = JSON.parse(options.body);
      const token = body.email === 'a@test.local' ? 'token-a' : 'token-b';
      return response(200, { success: true, data: { accessToken: token } });
    }
    const auth = options.headers?.Authorization;
    if (!auth) return response(401, {});
    if (auth === 'Bearer token-a') return response(200, {});
    if (auth === 'Bearer token-b') {
      return url.endsWith('/api/v1/users')
        ? response(bUsersStatus, {})
        : response(403, {});
    }
    return response(401, {});
  };

const accounts = {
  accountA: { email: 'a@test.local', password: 'pw' },
  accountB: { email: 'b@test.local', password: 'pw' },
};

describe('Stage 7 authz A/B matrix', () => {
  it('covers permitted (200), denied (403) and unauthenticated (401)', () => {
    const expected = new Set(matrix.map((row) => row.expected));
    expect(expected.has(200)).toBe(true);
    expect(expected.has(403)).toBe(true);
    expect(expected.has(401)).toBe(true);
    expect(matrix.some((row) => row.account === 'accountA')).toBe(true);
    expect(matrix.some((row) => row.account === 'accountB')).toBe(true);
  });

  it('passes when every matrix case matches its expected status', async () => {
    const result = await runAuthzSuite({
      baseUrl: 'https://staging.example.com',
      accounts,
      matrix,
      fetchImpl: makeFetch(),
      generatedAt: '2026-12-15T00:00:00.000Z',
    });
    expect(result.ok).toBe(true);
    expect(result.results).toHaveLength(matrix.length);
    expect(result.junitXml).toContain('tests="6"');
    expect(result.junitXml).toContain('failures="0"');
  });

  it('fails closed when unauthorized access is allowed (200 instead of 403)', async () => {
    const result = await runAuthzSuite({
      baseUrl: 'https://staging.example.com',
      accounts,
      matrix,
      fetchImpl: makeFetch({ bUsersStatus: 200 }),
    });
    expect(result.ok).toBe(false);
    const failed = result.results.find(
      (row) => row.id === 'AUTHZ-B-USER-USERS'
    );
    expect(failed.pass).toBe(false);
    expect(failed.error).toContain('BOLA/BFLA');
    expect(result.junitXml).toContain('failures="1"');
  });

  it('fails closed when accounts or staging URL are missing', async () => {
    const missingAccounts = await runAuthzSuite({
      baseUrl: 'https://staging.example.com',
      accounts: {},
      matrix,
      fetchImpl: makeFetch(),
    });
    expect(missingAccounts.ok).toBe(false);
    expect(
      missingAccounts.results.every((row) =>
        row.account === 'anonymous' ? row.pass : !row.pass
      )
    ).toBe(true);

    const noUrl = await runAuthzSuite({
      baseUrl: '',
      accounts,
      matrix,
      fetchImpl: makeFetch(),
    });
    expect(noUrl.ok).toBe(false);
    expect(noUrl.results[0].id).toBe('TARGET-GUARD');
  });

  it('blocks when staging URL equals production URL', () => {
    const guard = validateAuthzTargets({
      stagingUrl: 'https://app.example.com',
      prodUrl: 'https://app.example.com',
    });
    expect(guard.ok).toBe(false);
    expect(guard.errors.join(' ')).toContain('PROD_URL');
  });

  it('extracts accessToken from globalResponse and writes JUnit', () => {
    expect(extractAccessToken({ data: { accessToken: 'abc' } })).toBe('abc');
    expect(extractAccessToken({ token: 'xyz' })).toBe('xyz');
    expect(extractAccessToken({ data: {} })).toBeNull();
    expect(
      buildJunit([
        {
          id: 'X',
          account: 'anonymous',
          method: 'GET',
          path: '/api/v1/users',
          expected: 401,
          actual: 401,
          pass: true,
        },
      ])
    ).toContain('<testcase');
  });
});

describe('Stage 7 rate-limit burst k6 script', () => {
  it('uses a custom 429 Counter and count>=1 threshold, not http_req_failed', () => {
    expect(burstScript).toContain("new Counter('rate_limit_429')");
    expect(burstScript).toMatch(/rate_limit_429:\s*\['count>=1'\]/);
    expect(burstScript).not.toContain('http_req_failed');
  });

  it('tests login, OTP and password reset sensitive endpoints', () => {
    expect(burstScript).toContain('/api/v1/auth/signin');
    expect(burstScript).toContain('/api/v1/auth/verify-otp');
    expect(burstScript).toContain('/api/v1/auth/forgot-password');
    expect(burstScript).toContain('/api/v1/auth/change-password');
    expect(burstScript).toContain('RATE_LIMIT_TEST_EMAIL');
  });
});
