import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  ADVISORY_TAGS,
  MANUAL_CHECKLIST_2_2,
  BLOCKING_TAGS,
  buildAuditPlan,
  buildManualChecklistReport,
  buildViolationFingerprints,
  requireRoleAccounts,
} from '../../e2e/a11y/audit-plan.mjs';

const deploy = parse(
  readFileSync(
    new URL('../../.github/workflows/deploy.yml', import.meta.url),
    'utf8'
  )
);
const specText = readFileSync(
  new URL('../../e2e/a11y/stage7-audit.spec.js', import.meta.url),
  'utf8'
);
const planText = readFileSync(
  new URL('../../e2e/a11y/audit-plan.mjs', import.meta.url),
  'utf8'
);

const roleEnv = {
  E2E_ADMIN_EMAIL: 'admin@test.local',
  E2E_ADMIN_PASSWORD: 'pw',
  E2E_SECURITY_USER_B_EMAIL: 'user@test.local',
  E2E_SECURITY_USER_B_PASSWORD: 'pw',
  E2E_MANAGER_EMAIL: 'manager@test.local',
  E2E_MANAGER_PASSWORD: 'pw',
};

describe('Stage 7 a11y audit plan', () => {
  it('iterates all roles and key pages, plus public pages anonymous', () => {
    const plan = buildAuditPlan(roleEnv);
    expect(plan.accounts.map((account) => account.role)).toEqual([
      'admin',
      'user',
      'manager',
    ]);
    const ids = plan.targets.map((target) => target.id);
    expect(ids).toContain('anonymous-signIn');
    expect(ids).toContain('anonymous-signUp');
    for (const role of ['admin', 'user', 'manager']) {
      for (const page of ['home', 'users', 'sales', 'products', 'clients']) {
        expect(ids).toContain(`${role}-${page}`);
      }
    }
  });

  it('keeps WCAG 2.1 AA blocking tags separate from advisory WCAG 2.2 AA', () => {
    expect(BLOCKING_TAGS).toEqual(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
    expect(ADVISORY_TAGS).toEqual(['wcag22aa']);
    expect(BLOCKING_TAGS).not.toContain('wcag22aa');
  });

  it('reports the manual 2.2 AA checklist as advisory, not blocking', () => {
    const report = buildManualChecklistReport();
    expect(report.blocking).toBe(false);
    expect(MANUAL_CHECKLIST_2_2.map((item) => item.id)).toEqual([
      '2.4.11',
      '2.5.7',
      '3.2.6',
      '3.3.7',
      '3.3.8',
    ]);
  });

  it('fails closed when role credentials are missing', () => {
    expect(() => requireRoleAccounts({})).toThrow(
      /Credenciales de staging faltantes/
    );
    expect(() =>
      requireRoleAccounts({ ...roleEnv, E2E_MANAGER_PASSWORD: '' })
    ).toThrow(/manager: password/);
  });

  it('builds stable violation fingerprints compatible with Stage 4 baseline', () => {
    const fingerprints = buildViolationFingerprints('/signIn', [
      { id: 'label', nodes: [{ target: ['#email'] }, { target: ['#pw'] }] },
    ]);
    expect(fingerprints).toEqual([
      '/signIn::label::#email',
      '/signIn::label::#pw',
    ]);
  });
});

describe('Stage 7 a11y audit script constraints', () => {
  it('does not use rule disabling or subtree clipping helpers', () => {
    for (const text of [specText, planText]) {
      expect(text).not.toMatch(/\bexclude\s*\(/);
      expect(text).not.toMatch(/\bdisableRules\s*\(/);
    }
  });

  it('separates blocking and advisory reports and attaches evidence', () => {
    expect(specText).toContain('violations');
    expect(specText).toContain('advisory');
    expect(specText).toContain('testInfo.attach');
    expect(specText).toContain('violationFingerprints');
  });
});

describe('Stage 7 a11y workflow wiring', () => {
  const job = deploy.jobs['quality-a11y-audit'];
  const workflowText = JSON.stringify(deploy);

  it('runs as a single job (not matrix) after Stage 7 testing', () => {
    expect(job).toBeTruthy();
    expect(job.strategy?.matrix).toBeUndefined();
    expect(job.needs).toContain('stage7-testing-complete');
  });

  it('reuses the Stage 4 baseline ratchet with fail-closed verdict', () => {
    expect(workflowText).toContain('playwright.stage7-a11y.config.js');
    expect(workflowText).toContain('a11y-baseline.mjs');
    expect(workflowText).toContain('--baseline=e2e/a11y-baseline.json');
    expect(workflowText).toContain(
      '--reports-dir=e2e/a11y-reports/stage7/violations'
    );
    expect(workflowText).not.toContain(
      '--reports-dir=e2e/a11y-reports/stage7/advisory'
    );
  });

  it('uploads evidence always and connects strict quality aggregators', () => {
    expect(workflowText).toContain('evidence-quality-a11y-audit-');
    const upload = job.steps.find(
      (step) => step.uses && step.uses.startsWith('actions/upload-artifact')
    );
    expect(upload.if).toContain('always()');

    const aggregator = deploy.jobs['stage7-quality-complete'];
    expect(aggregator.needs).toContain('quality-a11y-audit');
    expect(JSON.stringify(aggregator)).toContain('stage7-quality');
    expect(deploy.jobs['stage7-complete'].needs).toContain(
      'stage7-quality-complete'
    );
  });
});
