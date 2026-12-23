import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';

const workflowText = readFileSync(
  new URL('../../.github/workflows/scheduled-security.yml', import.meta.url),
  'utf8'
);
const workflow = parse(workflowText);
const securityDoc = readFileSync(
  new URL('../../docs/security/SECURITY.md', import.meta.url),
  'utf8'
);
const parentSpec = readFileSync(
  new URL(
    '../../openspec/specs/ci-scheduled-security-review/spec.md',
    import.meta.url
  ),
  'utf8'
);

describe('scheduled-security.yml — scheduled Trivy full scan', () => {
  const job = workflow.jobs['trivy-full-scan'];

  it('runs under the weekly cron and workflow_dispatch without duplicating push scans', () => {
    expect(workflow.on.schedule).toEqual([{ cron: '0 3 * * 1' }]);
    expect(workflow.on).toHaveProperty('workflow_dispatch');
    expect(job.if).toContain("github.event_name != 'push'");
  });

  it('checks out first, then runs Trivy fs HIGH/CRITICAL SARIF in audit mode', () => {
    const checkoutIndex = job.steps.findIndex(
      (step) =>
        typeof step.uses === 'string' &&
        step.uses.startsWith('actions/checkout@')
    );
    expect(checkoutIndex).toBe(0);
    const trivy = job.steps.find(
      (step) =>
        typeof step.uses === 'string' &&
        step.uses.startsWith('aquasecurity/trivy-action@')
    );
    expect(trivy).toBeTruthy();
    expect(trivy.uses).toContain('aquasecurity/trivy-action@');
    expect(trivy.uses).toMatch(/@[0-9a-f]{40}\b/);
    expect(trivy.uses).toContain('b6643a29fecd7f34b3597bc6acb0a98b03d33ff8');
    expect(trivy.with).toMatchObject({
      'scan-type': 'fs',
      'scan-ref': '.',
      severity: 'CRITICAL,HIGH',
      format: 'sarif',
      output: 'trivy.sarif',
    });
    expect(trivy.with).not.toHaveProperty('exit-code');
  });

  it('uploads SARIF to the Security tab with category trivy and stores the artifact 30d', () => {
    expect(job.permissions).toMatchObject({
      contents: 'read',
      'security-events': 'write',
    });
    const uploadSarif = job.steps.find(
      (step) =>
        typeof step.uses === 'string' &&
        step.uses.startsWith('github/codeql-action/upload-sarif@')
    );
    expect(uploadSarif.with).toMatchObject({
      sarif_file: 'trivy.sarif',
      category: 'trivy',
    });
    const artifact = job.steps.find(
      (step) =>
        step.with &&
        step.with.name === 'trivy-sarif' &&
        typeof step.uses === 'string' &&
        step.uses.startsWith('actions/upload-artifact@')
    );
    expect(artifact).toBeTruthy();
    expect(artifact.with).toMatchObject({
      name: 'trivy-sarif',
      path: 'trivy.sarif',
      'retention-days': 30,
    });
  });
});

describe('scheduled-security.yml — scheduled npm audit', () => {
  const job = workflow.jobs['npm-audit'];

  it('checks out, sets up Node from .nvmrc with npm cache, and runs high-level audit in audit mode', () => {
    expect(job.if).toContain("github.event_name != 'push'");
    expect(job['continue-on-error']).toBe(true);
    expect(job.steps[0].uses).toMatch(/^actions\/checkout@/);
    const setupNode = job.steps.find(
      (step) =>
        typeof step.uses === 'string' &&
        step.uses.startsWith('actions/setup-node@')
    );
    expect(setupNode.with).toMatchObject({
      'node-version-file': '.nvmrc',
      cache: 'npm',
    });
    const run = job.steps.find((step) =>
      String(step.run ?? '').includes('npm audit --audit-level=high')
    );
    expect(run).toBeTruthy();
  });
});

describe('scheduled-security.yml — existing Gitleaks ownership preserved', () => {
  it('keeps gitleaks JSON + SARIF uploads, notify-failure and top-level permissions', () => {
    expect(workflow.permissions).toMatchObject({ contents: 'read' });
    const gitleaks = workflow.jobs['gitleaks-full-scan'];
    expect(gitleaks).toBeTruthy();
    expect(gitleaks.permissions).toMatchObject({
      contents: 'read',
      'security-events': 'write',
    });
    const steps = gitleaks.steps;
    const artifact = steps.find(
      (step) => step.with && step.with.name === 'gitleaks-report'
    );
    expect(artifact.with).toMatchObject({
      name: 'gitleaks-report',
      path: 'gitleaks-report.json',
      'retention-days': 30,
    });
    const sarif = steps.find(
      (step) =>
        typeof step.uses === 'string' &&
        step.uses.startsWith('github/codeql-action/upload-sarif@')
    );
    expect(sarif.with).toMatchObject({
      sarif_file: 'gitleaks.sarif',
      category: 'gitleaks',
    });
    expect(workflow.jobs['notify-failure']).toBeTruthy();
  });

  it('keeps dead-man-ping heartbeat watching the new scheduled jobs', () => {
    const needs = workflow.jobs['dead-man-ping'].needs;
    expect(needs).toEqual(
      expect.arrayContaining(['trivy-full-scan', 'npm-audit'])
    );
  });
});

describe('documentation and parent spec annotation', () => {
  it('documents cadence, findings path, triage, ignore-unfixed decision and failure semantics', () => {
    expect(securityDoc).toContain('## Scheduled Trivy full scan + npm audit');
    expect(securityDoc).toContain('Monday 03:00 UTC');
    expect(securityDoc).toContain('category `trivy`');
    expect(securityDoc).toContain('`npm-audit`');
    expect(securityDoc).toContain('dismiss');
    expect(securityDoc).toContain('--ignore-unfixed');
    expect(securityDoc).toContain('continue-on-error: true');
    expect(securityDoc).toContain('infrastructure');
    expect(securityDoc).toContain('security.yml');
    expect(securityDoc).toContain('ci-enterprise.yml');
  });

  it('updates the parent spec ownership annotation to ci-scheduled-trivy', () => {
    expect(parentSpec).toContain('owned by `ci-scheduled-trivy`');
    expect(parentSpec).toContain(
      'security.yml` (owned by the archived `ci-security-enhance`'
    );
    expect(parentSpec).not.toContain(
      'scheduled-security.yml` or `.github/workflows/security.yml` (owned by sibling changes'
    );
  });
});
