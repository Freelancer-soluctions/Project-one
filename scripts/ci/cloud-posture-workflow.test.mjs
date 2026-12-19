import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';

const deploy = parse(
  readFileSync(
    new URL('../../.github/workflows/deploy.yml', import.meta.url),
    'utf8'
  )
);
const scheduled = parse(
  readFileSync(
    new URL('../../.github/workflows/scheduled-security.yml', import.meta.url),
    'utf8'
  )
);

describe('Stage 7 security workflow wiring', () => {
  it('chains DAST -> authz -> rate-limit and hosts strict security aggregator', () => {
    const jobs = deploy.jobs;
    expect(jobs['security-dast-active-scan'].needs).toContain(
      'stage7-testing-complete'
    );
    expect(jobs['security-api-authz-ab'].needs).toContain(
      'security-dast-active-scan'
    );
    expect(jobs['security-api-rate-limit-burst'].needs).toContain(
      'security-api-authz-ab'
    );
    expect(jobs['stage7-security-complete'].needs).toEqual(
      expect.arrayContaining([
        'security-dast-active-scan',
        'security-api-authz-ab',
        'security-api-rate-limit-burst',
      ])
    );
    expect(jobs['stage7-complete'].needs).toContain('stage7-security-complete');
  });

  it('keeps DAST evidence upload always and excludes Prowler from deploy.yml', () => {
    const deployText = JSON.stringify(deploy);
    expect(deployText).toContain('evidence-security-dast-active-scan-');
    expect(deployText).toContain('evidence-security-api-authz-ab-');
    expect(deployText).toContain('evidence-security-api-rate-limit-burst-');
    expect(deploy.jobs['security-cloud-posture-prowler']).toBeUndefined();
    expect(deploy.jobs['stage7-security-complete'].needs).not.toContain(
      'security-cloud-posture-prowler'
    );
  });
});

describe('Prowler scheduled cloud posture job', () => {
  const job = scheduled.jobs['security-cloud-posture-prowler'];
  const workflowText = JSON.stringify(scheduled);

  it('runs on cron, workflow_dispatch and IaC push', () => {
    expect(scheduled.on.schedule).toBeTruthy();
    expect(scheduled.on).toHaveProperty('workflow_dispatch');
    expect(scheduled.on.push.paths).toContain('infrastructure/**');
    expect(job.if).toContain("github.event_name != 'merge_group'");
  });

  it('uses OIDC with External ID, advisory -z, AWS services and CSV/HTML report', () => {
    expect(job.permissions['id-token']).toBe('write');
    expect(workflowText).toContain('role-external-id');
    expect(workflowText).toContain('prowler aws -z');
    expect(workflowText).toContain('--services s3 iam ec2');
    expect(workflowText).toContain('-M csv html');
    expect(workflowText).toContain('-o reports/prowler');
    expect(workflowText).toContain('prowler==5.55.0');
    expect(workflowText).toContain(
      'evidence-security-cloud-posture-prowler-${{ github.run_id }}'
    );
  });

  it('is outside stage7-security-complete and existing weekly jobs skip on push', () => {
    expect(deploy.jobs['stage7-security-complete'].needs).not.toContain(
      'security-cloud-posture-prowler'
    );
    expect(scheduled.jobs['gitleaks-full-scan'].if).toContain(
      "github.event_name != 'push'"
    );
    expect(scheduled.jobs['checkov-iac-weekly'].if).toContain(
      "github.event_name != 'push'"
    );
  });

  it('documents the advisory to blocking promotion with owner and deadline', () => {
    const doc = readFileSync(
      new URL('../../docs/ci-cd/stage7-security.md', import.meta.url),
      'utf8'
    );
    expect(doc).toContain('Promoción advisory → blocking');
    expect(doc).toContain('security lead');
    expect(doc).toContain('2027-01-15');
    expect(doc).toContain('cross-workflow');
  });
});
