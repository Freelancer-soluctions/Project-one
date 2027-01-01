import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG_PATH,
  FREE_TIER_SESSIONS,
  QUOTA_STATUS,
  REPORT_KIND,
  STAGE11_AGGREGATOR_REGISTRATION,
  evaluateActivation,
  validateConfig,
  verifyRumCoreWebVitals,
} from './rum-core-web-vitals.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'scripts', 'ci', 'rum-core-web-vitals.mjs');
const CONFIG = JSON.parse(
  fs.readFileSync(path.join(ROOT, DEFAULT_CONFIG_PATH), 'utf8')
);
const DEPLOY_TEXT = fs.readFileSync(
  path.join(ROOT, '.github', 'workflows', 'deploy.yml'),
  'utf8'
);
const DEPLOY = parse(DEPLOY_TEXT);
const NOW = new Date('2026-12-21T12:00:00Z');

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs)
    fs.rmSync(dir, { recursive: true, force: true });
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rum-cwv-'));
  createdDirs.push(dir);
  return dir;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

describe('configuration (tasks 1.1, 1.2, 1.3, 1.5)', () => {
  it('validates SSOT config as BLOCKING with Faro default and own fallback', () => {
    expect(validateConfig(CONFIG)).toEqual([]);
    expect(CONFIG.verdict).toBe('BLOCKING');
    expect(CONFIG.provider).toMatchObject({
      selected: 'grafana-faro',
      fallback: 'own-endpoint',
      adr: 'ADR-001',
    });
    expect(CONFIG.endpoint).toMatchObject({
      faroEnv: 'VITE_FARO_ENDPOINT',
      ownEndpointEnv: 'VITE_RUM_ENDPOINT',
      frontendEnabledEnv: 'VITE_FRONTEND_ENABLED',
      failClosed: true,
      noCookies: true,
    });
    expect(CONFIG.webVitals.package).toBe('web-vitals');
    expect(CONFIG.metrics).toEqual(['LCP', 'INP', 'CLS', 'FCP', 'TTFB']);
    expect(CONFIG.aggregatorRegistration).toEqual(
      STAGE11_AGGREGATOR_REGISTRATION
    );
  });

  it('requires 50k session free tier, unverified status and monitoring', () => {
    expect(CONFIG.freeTier).toMatchObject({
      sessionsPerMonth: FREE_TIER_SESSIONS,
      quotaStatus: QUOTA_STATUS,
      monitoringRequired: true,
    });
    expect(FREE_TIER_SESSIONS).toBe(50000);
    expect(QUOTA_STATUS).toBe('unverified-pending-confirmation');
    expect(CONFIG.freeTier.note).toMatch(/50k|50 000|50000/i);
    expect(CONFIG.freeTier.note).toMatch(/pendiente|verificar/i);
  });

  it('requires privacy defaults: no PII, no cookies, consent for user meta', () => {
    expect(CONFIG.privacy).toMatchObject({
      noPII: true,
      noCookies: true,
      consentRequiredForUserMeta: true,
      userMetaEnabled: false,
      consentEnv: 'VITE_RUM_CONSENT',
    });
    expect(CONFIG.privacy.allowedUserMetaKeys).toEqual([
      'role',
      'plan',
      'segment',
    ]);
  });

  it('rejects drift in provider, skip flag, quota, privacy or aggregator', () => {
    const cases = [
      (c) => (c.change = 'other'),
      (c) => (c.verdict = 'ADVISORY'),
      (c) => (c.conditionalSkip.flag = 'OTHER_FLAG'),
      (c) => (c.conditionalSkip.skipWhen = 'always'),
      (c) => (c.conditionalSkip.owner = 'other'),
      (c) => (c.provider.selected = 'datadog-rum'),
      (c) => (c.provider.fallback = 'none'),
      (c) => (c.freeTier.sessionsPerMonth = 10000),
      (c) => (c.freeTier.quotaStatus = 'verified'),
      (c) => (c.freeTier.monitoringRequired = false),
      (c) => (c.metrics = ['LCP']),
      (c) => (c.webVitals.package = 'other'),
      (c) => (c.webVitals.exports = ['onLCP']),
      (c) => (c.endpoint.failClosed = false),
      (c) => (c.endpoint.faroEnv = 'OTHER_ENV'),
      (c) => (c.privacy.noPII = false),
      (c) => (c.privacy.noCookies = false),
      (c) => (c.privacy.consentRequiredForUserMeta = false),
      (c) => (c.privacy.userMetaEnabled = true),
      (c) => (c.privacy.allowedUserMetaKeys = ['email']),
      (c) => (c.verification.deployJob = 'other-job'),
      (c) => (c.aggregatorRegistration.job = 'other-job'),
      (c) => (c.aggregatorRegistration.conditionalSkip.flag = 'OTHER'),
    ];
    for (const mutate of cases) {
      const config = clone(CONFIG);
      mutate(config);
      expect(validateConfig(config).length).toBeGreaterThan(0);
    }
    expect(validateConfig(null).join(' ')).toMatch(/object/);
  });
});

describe('client integration (tasks 1.1, 1.2, 1.3, 1.4)', () => {
  it('declares web-vitals in apps/client and integrates the five metrics', () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'apps', 'client', 'package.json'), 'utf8')
    );
    expect(pkg.dependencies['web-vitals']).toBeTruthy();
    const rum = fs.readFileSync(
      path.join(ROOT, 'apps', 'client', 'src', 'config', 'rum.js'),
      'utf8'
    );
    expect(rum).toContain("from 'web-vitals'");
    for (const name of ['onCLS', 'onINP', 'onLCP', 'onFCP', 'onTTFB']) {
      expect(rum).toMatch(new RegExp(`\\b${name}\\b`));
    }
    expect(rum).toContain('VITE_FRONTEND_ENABLED');
    expect(rum).toContain('VITE_FARO_ENDPOINT');
    expect(rum).toContain('VITE_RUM_ENDPOINT');
    expect(rum).toContain("'omit'");
    expect(rum).not.toMatch(/document\.cookie/);
  });

  it('wires RUM init in main.jsx and documents env vars', () => {
    const main = fs.readFileSync(
      path.join(ROOT, 'apps', 'client', 'src', 'main.jsx'),
      'utf8'
    );
    expect(main).toContain("from './config/rum'");
    expect(main).toContain('rum.init');
    const envExample = fs.readFileSync(
      path.join(ROOT, 'apps', 'client', '.env.example'),
      'utf8'
    );
    for (const name of [
      'VITE_FRONTEND_ENABLED',
      'VITE_FARO_ENDPOINT',
      'VITE_RUM_ENDPOINT',
      'VITE_RUM_CONSENT',
    ]) {
      expect(envExample).toContain(name);
    }
  });

  it('has a unit test covering the Frontend disabled skip path', () => {
    const testText = fs.readFileSync(
      path.join(ROOT, CONFIG.webVitals.unitTest),
      'utf8'
    );
    expect(testText).toContain('FRONTEND_ENABLED');
    expect(testText).toMatch(/frontend-disabled/);
    expect(testText).toMatch(/skip/i);
  });
});

describe('conditional skip path (tasks 1.4, 1.6)', () => {
  it('skips when FRONTEND_ENABLED is false, absent or not literal true', () => {
    for (const frontendEnabled of [
      false,
      undefined,
      null,
      '',
      'false',
      '0',
      'no',
      'TRUE',
      ' true ',
    ]) {
      const result = evaluateActivation({ frontendEnabled });
      expect(result).toEqual({
        kind: 'stage11-rum-core-web-vitals-activation',
        verdict: 'SKIPPED',
        active: false,
        skipped: true,
        reason: 'frontend-disabled',
      });
    }
  });

  it('activates only when FRONTEND_ENABLED is literal true (strict, matches workflow)', () => {
    for (const frontendEnabled of [true, 'true']) {
      const result = evaluateActivation({ frontendEnabled });
      expect(result).toEqual({
        kind: 'stage11-rum-core-web-vitals-activation',
        verdict: 'PASS',
        active: true,
        skipped: false,
        reason: 'frontend-enabled',
      });
    }
  });

  it('deploy job is conditionally skipped by FRONTEND_ENABLED', () => {
    const job = DEPLOY.jobs['cd-stage11-rum-core-web-vitals'];
    expect(job).toBeTruthy();
    expect(String(job.if)).toBe("success() && vars.FRONTEND_ENABLED == 'true'");
    expect(String(job.if)).toContain('FRONTEND_ENABLED');
  });
});

describe('repository verification (tasks 1.1-1.6, 2.2)', () => {
  it('passes verify on the real repository', () => {
    const report = verifyRumCoreWebVitals({
      config: CONFIG,
      root: ROOT,
      now: NOW,
    });
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.errors).toEqual([]);
    expect(report.checks).toMatchObject({
      config: true,
      webVitalsDependency: true,
      clientModule: true,
      wiredIn: true,
      unitTest: true,
      endpointConfig: true,
      documentation: true,
      traceability: true,
      pipeline: true,
      deployJob: true,
      skipPath: true,
      aggregatorRegistration: true,
    });
    expect(report.freeTier).toEqual({
      sessionsPerMonth: 50000,
      quotaStatus: 'unverified-pending-confirmation',
    });
  });

  it('fails closed when required client, docs or pipeline files are missing', () => {
    const dir = tmpDir();
    const missing = verifyRumCoreWebVitals({
      config: CONFIG,
      root: dir,
      now: NOW,
    });
    expect(missing.verdict).toBe('FAIL');
    expect(missing.checks.webVitalsDependency).toBe(false);
    expect(missing.checks.clientModule).toBe(false);
    expect(missing.checks.documentation).toBe(false);
    expect(missing.checks.pipeline).toBe(false);
    expect(missing.checks.deployJob).toBe(false);

    const badConfig = clone(CONFIG);
    badConfig.privacy.noPII = false;
    const bad = verifyRumCoreWebVitals({
      config: badConfig,
      root: ROOT,
      now: NOW,
    });
    expect(bad.verdict).toBe('FAIL');
    expect(bad.checks.config).toBe(false);

    expect(
      verifyRumCoreWebVitals({ config: CONFIG, root: ROOT, now: 'bad' }).verdict
    ).toBe('FAIL');
  });
});

describe('deploy wiring and documentation', () => {
  it('deploy job runs verify with setup-monorepo and uploads 90d evidence', () => {
    const job = DEPLOY.jobs['cd-stage11-rum-core-web-vitals'];
    expect(job.name).toMatch(/Stage 11: RUM Core Web Vitals/);
    expect(job.permissions).toMatchObject({ contents: 'read' });
    const steps = job.steps;
    const runText = steps.map((s) => String(s.run || '')).join('\n');
    expect(runText).toMatch(/set -euo pipefail/);
    expect(runText).toMatch(
      /node scripts\/ci\/rum-core-web-vitals\.mjs verify/
    );
    expect(runText).toMatch(/config\/rum-core-web-vitals\.json/);
    expect(
      steps.some(
        (s) =>
          s.uses?.startsWith('actions/upload-artifact@') &&
          String(s.with?.name || '').includes(
            'evidence-stage11-rum-core-web-vitals-${{ github.run_id }}'
          ) &&
          s.if === 'always()' &&
          s.with?.['retention-days'] === 90
      )
    ).toBe(true);
    const harden = steps.find((s) =>
      String(s.uses || '').startsWith('step-security/harden-runner@')
    );
    expect(harden?.uses).toContain('1d88384fd173af6ecb012dfd0264a306b711241a');
  });

  it('documents Faro, quota, privacy, skip path and fallback', () => {
    const doc = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'stage11-rum-core-web-vitals.md'),
      'utf8'
    );
    expect(doc).toMatch(/Grafana Faro/i);
    expect(doc).toMatch(/web-vitals/i);
    expect(doc).toMatch(/50\s?000|50k/i);
    expect(doc).toMatch(/unverified|sin verificar|pendiente/i);
    expect(doc).toMatch(/PII/i);
    expect(doc).toMatch(/cookie/i);
    expect(doc).toMatch(/consent/i);
    expect(doc).toContain('FRONTEND_ENABLED');
    expect(doc).toMatch(/own endpoint|endpoint propio/i);
    const pipeline = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
      'utf8'
    );
    expect(pipeline).toMatch(
      /cd-stage11-rum-core-web-vitals \[BLOCKING, cond\. skip no-frontend\] \(exists\)/
    );
  });
});

describe('CLI', () => {
  function runCli(args) {
    try {
      return {
        status: 0,
        stdout: execFileSync(process.execPath, [CLI, ...args], {
          cwd: ROOT,
          encoding: 'utf8',
        }),
      };
    } catch (error) {
      return {
        status: error.status,
        stdout: String(error.stdout || ''),
        stderr: String(error.stderr || ''),
      };
    }
  }

  it('verify writes a PASS report and exits 0', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'verify.json');
    const result = runCli([
      'verify',
      '--config',
      DEFAULT_CONFIG_PATH,
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PASS/);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
  });

  it('activation handles FRONTEND_ENABLED true/false and exits 0 for SKIPPED', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'activation.json');
    let result = runCli([
      'activation',
      '--frontend-enabled',
      'false',
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/SKIPPED/);
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).skipped).toBe(true);

    result = runCli([
      'activation',
      '--frontend-enabled',
      'true',
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PASS/);
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).active).toBe(true);
  });

  it('exits 1 on FAIL and 2 on bad args/files', () => {
    const dir = tmpDir();
    const badConfig = clone(CONFIG);
    badConfig.verdict = 'ADVISORY';
    const badPath = path.join(dir, 'bad.json');
    fs.writeFileSync(badPath, JSON.stringify(badConfig));
    expect(runCli(['verify', '--config', badPath]).status).toBe(1);
    expect(
      runCli(['verify', '--config', path.join(dir, 'missing.json')]).status
    ).toBe(2);
    expect(runCli(['verify', '--now', 'bad']).status).toBe(2);
    expect(runCli(['activation']).status).toBe(2);
    expect(runCli(['activation', '--frontend-enabled', 'maybe']).status).toBe(
      2
    );
    expect(runCli(['unknown']).status).toBe(2);
  });
});
