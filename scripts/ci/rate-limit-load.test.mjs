import fs, { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  SAFE_RATE_FACTOR,
  buildExemptionHeader,
  classifyStatus,
  identityHeaders,
  parseIdentities,
  resolveRateLimitPlan,
} from '../../e2e/performance/rate-limit-load.js';
import {
  validateExemptionConfig,
  validateManifest,
} from './rate-limit-exemption.mjs';
import { evaluateLoadGate } from './load-gate-verdict.mjs';
import { evaluateSpike } from './spike-verdict.mjs';
import { evaluateStageAggregator } from './stage-aggregator-verdict.mjs';

const EXEMPTION_CLI = fileURLToPath(
  new URL('./rate-limit-exemption.mjs', import.meta.url)
);
const deploy = parse(
  readFileSync(
    new URL('../../.github/workflows/deploy.yml', import.meta.url),
    'utf8'
  )
);
const loadScript = readFileSync(
  new URL('../../e2e/performance/load-test.js', import.meta.url),
  'utf8'
);
const spikeScript = readFileSync(
  new URL('../../e2e/performance/spike-test.js', import.meta.url),
  'utf8'
);
const manifest = JSON.parse(
  readFileSync(
    new URL(
      '../../docs/ci-cd/stage8-waf-scope-down-manifest.json',
      import.meta.url
    ),
    'utf8'
  )
);

const thresholds = { p95Ms: 500, errorRate: 0.05 };
function summary(overrides = {}) {
  return {
    version: 1,
    kind: 'stage8-load-summary',
    metrics: {
      http_req_duration: { values: { 'p(95)': 220 } },
      http_req_failed: { values: { rate: 0.01 } },
      dropped_iterations: { values: { count: 0 } },
      http_429: { values: { count: 0 } },
      rate_limit_expected_429: { values: { count: 0 } },
      rate_limit_unexpected_429: { values: { count: 0 } },
      rate_limit_unexpected_503: { values: { count: 0 } },
      http_reqs: { values: { count: 1200, rate: 20 } },
      ...overrides,
    },
  };
}

describe('identities and safe offered rate', () => {
  it('parses multiple identities with headers and cookies', () => {
    const identities = parseIdentities(
      JSON.stringify([
        { id: 'user-1', headers: { Authorization: 'Bearer a' } },
        { id: 'user-2', cookies: { session: 'b' } },
      ])
    );
    expect(identities).toHaveLength(2);
    expect(identityHeaders(identities[0])).toEqual({
      Authorization: 'Bearer a',
    });
    expect(identityHeaders(identities[1])).toEqual({
      Cookie: 'session=b',
    });
  });

  it('rejects invalid identity JSON or identity without credentials', () => {
    expect(() => parseIdentities('{bad')).toThrow('JSON válido');
    expect(() => parseIdentities('[{"id":"x"}]')).toThrow(
      'sin headers ni cookies'
    );
    expect(() => parseIdentities('[{"headers":{}}]')).toThrow('sin id');
  });

  it('keeps offered rate per identity strictly below the identity limit', () => {
    const identities = [
      { id: 'u1', headers: { Authorization: 'a' } },
      { id: 'u2', headers: { Authorization: 'b' } },
      { id: 'u3', headers: { Authorization: 'c' } },
    ];
    const plan = resolveRateLimitPlan({
      active: true,
      rate: 1000,
      identities,
      identityLimit: 30,
      windowSeconds: 60,
    });
    expect(plan.mode).toBe('identity');
    expect(plan.belowLimit).toBe(true);
    expect(plan.offeredPerIdentityPerWindow).toBeLessThan(30);
    expect(plan.rate).toBeCloseTo((30 * SAFE_RATE_FACTOR * 3) / 60, 3);
  });

  it('uses a single generator (1 IP) and rate below limit for anonymous login/OTP', () => {
    const plan = resolveRateLimitPlan({
      active: true,
      rate: 50,
      identities: [],
      anonLimit: 10,
      windowSeconds: 60,
    });
    expect(plan.mode).toBe('anonymous-single-ip');
    expect(plan.singleIp).toBe(true);
    expect(plan.belowLimit).toBe(true);
    expect(plan.offeredPerWindow).toBeLessThan(10);
    expect(plan.rate).toBeLessThan(10 / 60);
  });

  it('marks the plan N/A when staging has no rate-limit active', () => {
    const plan = resolveRateLimitPlan({ active: false, rate: 20 });
    expect(plan).toMatchObject({ active: false, status: 'N/A', mode: 'none' });
    expect(plan.limit).toBeNull();
  });
});

describe('429 expected vs unexpected classification', () => {
  it('classifies 429 within the offered rate as unexpected', () => {
    expect(
      classifyStatus({ status: 429, offeredPerWindow: 8, limit: 10 })
    ).toBe('unexpected_429');
  });

  it('classifies 429 above/at the limit as expected (limit exceeded by design)', () => {
    expect(
      classifyStatus({ status: 429, offeredPerWindow: 10, limit: 10 })
    ).toBe('expected_429');
    expect(
      classifyStatus({ status: 429, offeredPerWindow: 12, limit: 10 })
    ).toBe('expected_429');
  });

  it('classifies 503 under legitimate load as unexpected', () => {
    expect(
      classifyStatus({ status: 503, offeredPerWindow: 5, limit: 10 })
    ).toBe('unexpected_503');
    expect(
      classifyStatus({ status: 200, offeredPerWindow: 5, limit: 10 })
    ).toBeNull();
  });
});

describe('exemption policy (header only, staging only, in manifest)', () => {
  it('validates the versioned manifest', () => {
    const result = validateManifest(manifest);
    expect(result.ok).toBe(true);
    expect(manifest.exemptions[0]).toMatchObject({
      environment: 'staging',
      type: 'header',
      headerName: 'X-Stage8-Scope-Down',
      secretRef: 'RATE_LIMIT_EXEMPTION_SECRET',
    });
  });

  it('accepts a registered secret header in staging', () => {
    const result = validateExemptionConfig({
      manifest,
      environment: 'staging',
      header: 'X-Stage8-Scope-Down',
      secretSet: true,
    });
    expect(result.ok).toBe(true);
    expect(result.exemption.headerName).toBe('X-Stage8-Scope-Down');
  });

  it('rejects an exemption configured by IP', () => {
    const result = validateExemptionConfig({
      manifest,
      environment: 'staging',
      header: '',
      secretSet: false,
      ip: '203.0.113.10',
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('IP');
  });

  it('rejects production and unregistered/secretless headers', () => {
    const production = validateExemptionConfig({
      manifest,
      environment: 'production',
      header: 'X-Stage8-Scope-Down',
      secretSet: true,
    });
    expect(production.ok).toBe(false);
    expect(production.errors.join(' ')).toContain('staging');

    const unregistered = validateExemptionConfig({
      manifest,
      environment: 'staging',
      header: 'X-Other',
      secretSet: true,
    });
    expect(unregistered.ok).toBe(false);
    expect(unregistered.errors.join(' ')).toContain('no registrada');

    const noSecret = validateExemptionConfig({
      manifest,
      environment: 'staging',
      header: 'X-Stage8-Scope-Down',
      secretSet: false,
    });
    expect(noSecret.ok).toBe(false);
    expect(noSecret.errors.join(' ')).toContain('sin secreto');
  });

  it('rejects IP-based exemptions in the manifest itself', () => {
    const result = validateManifest({
      exemptions: [
        {
          id: 'bad',
          environment: 'staging',
          type: 'ip',
          headerName: 'X-Bad',
          secretRef: 'SECRET',
          ip: '1.2.3.4',
        },
      ],
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('IP');
  });

  it('buildExemptionHeader only allows secret header in staging', () => {
    expect(
      buildExemptionHeader({
        headerName: 'X-Stage8-Scope-Down',
        secret: 's3cret',
        environment: 'staging',
      })
    ).toEqual({ 'X-Stage8-Scope-Down': 's3cret' });
    expect(() =>
      buildExemptionHeader({
        headerName: 'X-Stage8-Scope-Down',
        secret: 's3cret',
        environment: 'production',
      })
    ).toThrow('STAGING');
    expect(() =>
      buildExemptionHeader({
        headerName: 'X-Forwarded-For',
        secret: 's3cret',
        environment: 'staging',
      })
    ).toThrow('IP');
  });

  it('CLI exits 1 on IP or production exemption and 0 on valid staging header', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rl-exempt-'));
    let failed = false;
    try {
      execFileSync(
        process.execPath,
        [
          EXEMPTION_CLI,
          '--manifest',
          'docs/ci-cd/stage8-waf-scope-down-manifest.json',
          '--environment',
          'staging',
          '--ip',
          '203.0.113.1',
        ],
        { stdio: 'pipe', cwd: path.resolve('.') }
      );
    } catch {
      failed = true;
    }
    expect(failed).toBe(true);

    execFileSync(
      process.execPath,
      [
        EXEMPTION_CLI,
        '--manifest',
        'docs/ci-cd/stage8-waf-scope-down-manifest.json',
        '--environment',
        'staging',
        '--header',
        'X-Stage8-Scope-Down',
        '--secret-set',
        'true',
        '--out',
        path.join(dir, 'exemption.json'),
      ],
      { stdio: 'pipe', cwd: path.resolve('.') }
    );
    expect(fs.existsSync(path.join(dir, 'exemption.json'))).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe('load script and verdict counters', () => {
  it('load-test counts expected/unexpected 429 and unexpected 503 per identity with thresholds', () => {
    expect(loadScript).toContain("new Counter('rate_limit_expected_429')");
    expect(loadScript).toContain("new Counter('rate_limit_unexpected_429')");
    expect(loadScript).toContain("new Counter('rate_limit_unexpected_503')");
    expect(loadScript).toContain('rate_limit_unexpected_429');
    expect(loadScript).toContain('rate_limit_unexpected_503');
    expect(loadScript).toContain('identities[__ITER % identities.length]');
    expect(loadScript).toContain('RATE_LIMIT_ANON_PATH');
    expect(loadScript).toContain('RUN_ENV');
    expect(loadScript).toContain('RATE_LIMIT_LOAD_ACTIVE');
    expect(loadScript).toContain('summaryRateLimit');
    expect(loadScript).toContain("status: 'N/A'");
  });

  it('fails on unexpected 429 within the offered rate when rate-limit is active', () => {
    const result = evaluateLoadGate({
      summary: summary({
        rate_limit_unexpected_429: { values: { count: 2 } },
      }),
      thresholds,
      priorRuns: 5,
      rateLimitActive: true,
    });
    expect(result.status).toBe('FAIL');
    expect(result.blocking).toBe(true);
    expect(result.errors.join(' ')).toContain(
      '429 inesperados dentro del límite'
    );
    expect(result.rateLimit.status).toBe('FAIL');
  });

  it('fails on unexpected 503 under legitimate load', () => {
    const result = evaluateLoadGate({
      summary: summary({
        rate_limit_unexpected_503: { values: { count: 1 } },
      }),
      thresholds,
      priorRuns: 5,
      rateLimitActive: true,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('503 inesperados');
  });

  it('does not fail on expected 429 (limit exceeded by design)', () => {
    const result = evaluateLoadGate({
      summary: summary({
        rate_limit_expected_429: { values: { count: 4 } },
      }),
      thresholds,
      priorRuns: 5,
      rateLimitActive: true,
    });
    expect(result.status).toBe('PASS');
    expect(result.rateLimit.expected429).toBe(4);
    expect(result.errors).toEqual([]);
  });

  it('marks rateLimit N/A when staging has no rate-limit active', () => {
    const result = evaluateLoadGate({
      summary: summary(),
      thresholds,
      priorRuns: 5,
      rateLimitActive: false,
    });
    expect(result.status).toBe('PASS');
    expect(result.rateLimit).toEqual({
      active: false,
      status: 'N/A',
      expected429: 0,
      unexpected429: 0,
      unexpected503: 0,
    });
  });
});

describe('workflow wiring and aggregator', () => {
  const gate = deploy.jobs['performance-load-test-gate'];
  const job = deploy.jobs['performance-rate-limit-load'];
  const aggregator = deploy.jobs['stage8-performance-complete'];

  it('load gate passes rate-limit variables and secret identities/exemption', () => {
    const text = JSON.stringify(gate);
    expect(text).toContain('RATE_LIMIT_LOAD_ACTIVE');
    expect(text).toContain('secrets.RATE_LIMIT_LOAD_IDENTITIES');
    expect(text).toContain('RATE_LIMIT_IDENTITY_LIMIT');
    expect(text).toContain('RATE_LIMIT_ANON_LIMIT');
    expect(text).toContain('RATE_LIMIT_ANON_PATH');
    expect(text).toContain('secrets.RATE_LIMIT_EXEMPTION_SECRET');
    expect(text).toContain('--rate-limit-active');
  });

  it('conditional job runs only with rate-limit active and validates counters + exemption', () => {
    expect(job).toBeTruthy();
    expect(job.needs).toContain('performance-load-test-gate');
    expect(String(job.if)).toContain("vars.RATE_LIMIT_LOAD_ACTIVE == 'true'");
    expect(job.concurrency).toMatchObject({ group: 'deploy-staging' });
    const text = JSON.stringify(job);
    expect(text).toContain('scripts/ci/rate-limit-exemption.mjs');
    expect(text).toContain('stage8-waf-scope-down-manifest.json');
    expect(text).toContain('evidence-performance-rate-limit-load-');
    expect(text).toContain('evidence-performance-load-gate-');
    expect(text).not.toContain('http.post');
  });

  it('aggregator requires the conditional job and authorizes skip only when rate-limit inactive', () => {
    expect(aggregator.needs).toContain('performance-rate-limit-load');
    expect(
      evaluateStageAggregator({
        mode: 'stage8-performance',
        needs: { 'performance-rate-limit-load': { result: 'skipped' } },
        prodHpaEnabled: 'false',
        rateLimitActive: 'false',
      })
    ).toEqual([]);
    expect(
      evaluateStageAggregator({
        mode: 'stage8-performance',
        needs: { 'performance-rate-limit-load': { result: 'skipped' } },
        prodHpaEnabled: 'false',
        rateLimitActive: 'true',
      })
    ).toEqual(['performance-rate-limit-load: skipped']);
    expect(
      evaluateStageAggregator({
        mode: 'stage8-complete',
        needs: { 'stage8-performance-complete': { result: 'success' } },
      })
    ).toEqual([]);
  });

  it('spike job passes rate-limit variables and spike script owns the counters', () => {
    const spikeJob = deploy.jobs['performance-spike-test'];
    const jobText = JSON.stringify(spikeJob);
    expect(jobText).toContain('RATE_LIMIT_LOAD_ACTIVE');
    expect(jobText).toContain('secrets.RATE_LIMIT_LOAD_IDENTITIES');
    expect(jobText).toContain('secrets.RATE_LIMIT_EXEMPTION_SECRET');
    expect(jobText).toContain('RATE_LIMIT_ANON_PATH');
    expect(spikeScript).toContain("Counter('rate_limit_expected_429')");
    expect(spikeScript).toContain("Counter('rate_limit_unexpected_429')");
    expect(spikeScript).toContain("Counter('rate_limit_unexpected_503')");
    expect(spikeScript).toContain('parseIdentities');
    expect(spikeScript).toContain('classifyStatus');
    expect(spikeScript).toContain('rateLimit');
  });

  it('spike verdict fails on unexpected 429/503 only when rate-limit is active', () => {
    const baseSummary = {
      version: 1,
      kind: 'stage8-spike-summary',
      scenario: {
        baseRate: 10,
        burstRate: 50,
        baseSeconds: 120,
        burstSeconds: 60,
        recoverySeconds: 240,
      },
      bandPct: 10,
      phases: {
        base: { p95Ms: 100, errorRate: 0.01, requests: 1200 },
        burst: { p95Ms: 400, errorRate: 0.03, requests: 3000 },
        recovery: { p95Ms: 105, errorRate: 0.0105, requests: 2400 },
      },
      metrics: { dropped_iterations: { values: { count: 0 } } },
    };
    const pass = evaluateSpike({
      summary: {
        ...baseSummary,
        rateLimit: {
          active: true,
          expected429: 3,
          unexpected429: 0,
          unexpected503: 0,
        },
      },
    });
    expect(pass.status).toBe('PASS');
    expect(pass.rateLimit.status).toBe('PASS');

    const unexpected429 = evaluateSpike({
      summary: {
        ...baseSummary,
        rateLimit: {
          active: true,
          expected429: 0,
          unexpected429: 2,
          unexpected503: 0,
        },
      },
    });
    expect(unexpected429.status).toBe('FAIL');
    expect(unexpected429.errors.join(' ')).toContain('429 inesperados');

    const unexpected503 = evaluateSpike({
      summary: {
        ...baseSummary,
        rateLimit: {
          active: true,
          expected429: 0,
          unexpected429: 0,
          unexpected503: 1,
        },
      },
    });
    expect(unexpected503.status).toBe('FAIL');
    expect(unexpected503.errors.join(' ')).toContain('503 inesperados');

    const inactive = evaluateSpike({ summary: baseSummary });
    expect(inactive.status).toBe('PASS');
    expect(inactive.rateLimit).toEqual({
      active: false,
      status: 'N/A',
      expected429: 0,
      unexpected429: 0,
      unexpected503: 0,
    });
  });
});
