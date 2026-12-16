import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  evaluateZapReport,
  renderZapConfig,
  validateStagingTarget,
  validateZapConfig,
} from './security-dast.mjs';

const zapConfig = readFileSync(
  new URL('../../zap-af.yaml', import.meta.url),
  'utf8'
);
const deployWorkflow = readFileSync(
  new URL('../../.github/workflows/deploy.yml', import.meta.url),
  'utf8'
);

describe('validateZapConfig', () => {
  it('accepts the repository zap-af.yaml with workflow in-memory stats', () => {
    const result = validateZapConfig(zapConfig, {
      workflowText: deployWorkflow,
    });
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.summary.limits).toMatchObject({
      maxScanDurationInMins: 8,
      maxRuleDurationInMins: 2,
      threadPerHost: 2,
      delayInMs: 250,
    });
    expect(result.summary.monitorTests).toBeGreaterThanOrEqual(2);
  });

  it('fails closed when any mandatory limit is default/unlimited', () => {
    const broken = zapConfig.replace(
      'maxScanDurationInMins: 8',
      'maxScanDurationInMins: 0'
    );
    const result = validateZapConfig(broken, {
      workflowText: deployWorkflow,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('maxScanDurationInMins');
  });

  it('fails closed without auth context/users', () => {
    const broken = zapConfig.replace(
      / {6}authentication:\n(?: {8}.*\n| {10}.*\n)+/,
      ''
    );
    const result = validateZapConfig(broken, {
      workflowText: deployWorkflow,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('authentication');
  });

  it('fails closed without monitor tests or in-memory stats', () => {
    const noMonitor = zapConfig.replace(
      / {4}tests:\n(?: {6}.*\n| {8}.*\n)+/,
      ''
    );
    const result = validateZapConfig(noMonitor, {
      workflowText: deployWorkflow,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('Monitor Job Test');

    const withoutStats = validateZapConfig(zapConfig, {
      workflowText: '',
    });
    expect(withoutStats.ok).toBe(false);
    expect(withoutStats.errors.join(' ')).toContain('in-memory');
  });

  it('fails closed on invalid YAML', () => {
    expect(validateZapConfig('env: [unclosed').ok).toBe(false);
  });
});

describe('validateStagingTarget', () => {
  it('passes for staging target and rejects production/non-staging', () => {
    expect(
      validateStagingTarget({
        targetUrl: 'https://staging.example.com',
        stagingUrl: 'https://staging.example.com',
        prodUrl: 'https://app.example.com',
      }).ok
    ).toBe(true);

    const prod = validateStagingTarget({
      targetUrl: 'https://app.example.com',
      stagingUrl: 'https://staging.example.com',
      prodUrl: 'https://app.example.com',
    });
    expect(prod.ok).toBe(false);
    expect(prod.errors.join(' ')).toContain('no coincide con staging');

    const same = validateStagingTarget({
      targetUrl: 'https://app.example.com',
      stagingUrl: 'https://app.example.com',
      prodUrl: 'https://app.example.com',
    });
    expect(same.ok).toBe(false);
    expect(same.errors.join(' ')).toContain('coincide con PROD_URL');
  });

  it('fails closed when staging URL is missing or target uses http', () => {
    expect(
      validateStagingTarget({ targetUrl: 'https://staging.example.com' }).ok
    ).toBe(false);
    expect(
      validateStagingTarget({
        targetUrl: 'http://staging.example.com',
        stagingUrl: 'http://staging.example.com',
      }).ok
    ).toBe(false);
  });
});

describe('renderZapConfig', () => {
  it('substitutes env vars without leaking placeholders', () => {
    const rendered = renderZapConfig(zapConfig, {
      STAGING_URL: 'https://staging.example.com',
      ZAP_USERNAME: 'dast@example.com',
      ZAP_PASSWORD: "p'a ss",
    });
    expect(rendered).toContain('https://staging.example.com');
    expect(rendered).toContain('dast@example.com');
    expect(rendered).not.toContain('${STAGING_URL}');
    expect(rendered).not.toContain('${ZAP_PASSWORD}');
    expect(rendered).toContain('${targetUrl}');
  });

  it('throws when required env vars are missing', () => {
    expect(() =>
      renderZapConfig(zapConfig, {
        STAGING_URL: 'https://staging.example.com',
        ZAP_USERNAME: '',
      })
    ).toThrow('ZAP_PASSWORD');
  });
});

describe('evaluateZapReport', () => {
  const report = (riskcode) =>
    JSON.stringify({
      site: [
        {
          '@name': 'https://staging.example.com',
          alerts: [{ name: 'Alert', riskcode, riskdesc: 'x', url: '/a' }],
        },
      ],
    });

  it('passes with only low/medium findings', () => {
    const result = evaluateZapReport(report('2'));
    expect(result.ok).toBe(true);
    expect(result.counts.medium).toBe(1);
  });

  it('fails closed on high/critical findings (riskcode >= 3)', () => {
    expect(evaluateZapReport(report('3')).ok).toBe(false);
    const critical = evaluateZapReport(report('4'));
    expect(critical.ok).toBe(false);
    expect(critical.findings).toHaveLength(1);
  });

  it('fails closed when report is missing or invalid', () => {
    expect(evaluateZapReport('').ok).toBe(false);
    expect(evaluateZapReport('not-json').ok).toBe(false);
  });
});
