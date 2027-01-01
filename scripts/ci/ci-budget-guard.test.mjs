import { describe, expect, it, vi } from 'vitest';
import {
  billableMinutesFromMs,
  detectRepoVisibility,
  evaluateCiBudget,
  fetchMonthlyUsedMinutes,
  PRIVATE_MONTHLY_MINUTES,
  roundUpMinutes,
  runBudgetGuard,
} from './ci-budget-guard.mjs';

const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

describe('ci-budget-guard rounding', () => {
  it('rounds 3.2 minutes up to 4', () => {
    expect(roundUpMinutes(3.2 * 60)).toBe(4);
    expect(billableMinutesFromMs(192000)).toBe(4);
  });

  it('returns 0 for non-positive or invalid durations', () => {
    expect(roundUpMinutes(0)).toBe(0);
    expect(roundUpMinutes(-5)).toBe(0);
    expect(roundUpMinutes(Number.NaN)).toBe(0);
    expect(billableMinutesFromMs(undefined)).toBe(0);
  });
});

describe('evaluateCiBudget', () => {
  it('passes automatically for public repositories', () => {
    const verdict = evaluateCiBudget({
      visibility: 'public',
      usedMinutes: 999999,
      plannedMinutes: 500,
    });
    expect(verdict.ok).toBe(true);
    expect(verdict.mode).toBe('public');
  });

  it('applies the private threshold ($12/mes ≈ 2000 min at $0.006/min)', () => {
    expect(PRIVATE_MONTHLY_MINUTES).toBe(2000);
    const ok = evaluateCiBudget({
      visibility: 'private',
      usedMinutes: 1000,
      plannedMinutes: 35,
    });
    expect(ok.ok).toBe(true);
    expect(ok.limitMinutes).toBe(2000);
    expect(ok.projectedMinutes).toBe(1035);
  });

  it('fails closed when the private budget is exhausted or exceeded', () => {
    const exhausted = evaluateCiBudget({
      visibility: 'private',
      usedMinutes: 2000,
      plannedMinutes: 35,
    });
    expect(exhausted.ok).toBe(false);
    expect(exhausted.detail).toContain('excedido');

    const exactlyLimit = evaluateCiBudget({
      visibility: 'private',
      usedMinutes: 1965,
      plannedMinutes: 35,
    });
    expect(exactlyLimit.ok).toBe(true);

    const overLimit = evaluateCiBudget({
      visibility: 'private',
      usedMinutes: 1966,
      plannedMinutes: 35,
    });
    expect(overLimit.ok).toBe(false);
  });

  it('fails closed for unknown visibility', () => {
    const verdict = evaluateCiBudget({ visibility: '' });
    expect(verdict.ok).toBe(false);
    expect(verdict.mode).toBe('unknown');
  });

  it('honors custom thresholds', () => {
    const verdict = evaluateCiBudget({
      visibility: 'private',
      usedMinutes: 100,
      plannedMinutes: 50,
      monthlyBudgetUsd: 1,
      pricePerMinuteUsd: 0.01,
    });
    expect(verdict.limitMinutes).toBe(100);
    expect(verdict.ok).toBe(false);
  });
});

describe('GitHub API data source', () => {
  it('detects visibility from the repo API', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ visibility: 'private' })
    );
    await expect(
      detectRepoVisibility({ fetchImpl, repo: 'org/repo', token: 't' })
    ).resolves.toBe('private');
    expect(fetchImpl.mock.calls[0][0]).toContain('/repos/org/repo');
  });

  it('fails closed if the repo API fails', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, 403));
    await expect(
      detectRepoVisibility({ fetchImpl, repo: 'org/repo', token: 't' })
    ).rejects.toThrow('HTTP 403');
  });

  it('reads monthly usage from org billing, falling back to user billing', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({}, 404))
      .mockResolvedValueOnce(jsonResponse({ total_minutes_used: 123 }));
    await expect(
      fetchMonthlyUsedMinutes({ fetchImpl, repo: 'me/repo', token: 't' })
    ).resolves.toBe(123);
    expect(fetchImpl.mock.calls[1][0]).toContain(
      '/users/me/settings/billing/actions'
    );
  });

  it('throws if billing cannot be read', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({}, 500));
    await expect(
      fetchMonthlyUsedMinutes({ fetchImpl, repo: 'org/repo', token: 't' })
    ).rejects.toThrow('no se pudo leer el uso mensual');
  });
});

describe('runBudgetGuard', () => {
  it('passes public repos without calling billing', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ visibility: 'public' }));
    const result = await runBudgetGuard({
      env: { GITHUB_REPOSITORY: 'org/repo', GITHUB_TOKEN: 't' },
      fetchImpl,
    });
    expect(result.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('uses API usage in private repos and fails on exhaustion', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ visibility: 'private' }))
      .mockResolvedValueOnce(jsonResponse({ total_minutes_used: 1990 }));
    const result = await runBudgetGuard({
      env: {
        GITHUB_REPOSITORY: 'org/repo',
        GITHUB_TOKEN: 't',
        PLANNED_MINUTES: '35',
      },
      fetchImpl,
    });
    expect(result.ok).toBe(false);
    expect(result.projectedMinutes).toBe(2025);
  });

  it('accepts USAGE_MINUTES override and passes under threshold', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ visibility: 'private' })
    );
    const result = await runBudgetGuard({
      env: {
        GITHUB_REPOSITORY: 'org/repo',
        GITHUB_TOKEN: 't',
        USAGE_MINUTES: '500',
        PLANNED_MINUTES: '35',
      },
      fetchImpl,
    });
    expect(result.ok).toBe(true);
  });

  it('fails closed in private mode when cross-stage budget is exceeded', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ visibility: 'private' })
    );
    const result = await runBudgetGuard({
      env: {
        GITHUB_REPOSITORY: 'org/repo',
        GITHUB_TOKEN: 't',
        USAGE_MINUTES: '100',
        PLANNED_MINUTES: '35',
      },
      fetchImpl,
      crossStage: [
        {
          name: 'soak',
          monthlyMinutes: 3000,
        },
      ],
    });
    expect(result.ok).toBe(false);
    expect(result.crossStage.ok).toBe(false);
  });
});
