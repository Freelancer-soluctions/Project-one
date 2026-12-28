import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { evaluateStageAggregator } from './stage-aggregator-verdict.mjs';

const deploy = parse(
  readFileSync(
    new URL('../../.github/workflows/deploy.yml', import.meta.url),
    'utf8'
  )
);
const pipelineDoc = readFileSync(
  new URL('../../docs/ci-cd/ci-cd-pipeline-empresarial.md', import.meta.url),
  'utf8'
);
const securityDoc = readFileSync(
  new URL('../../docs/ci-cd/stage7-security.md', import.meta.url),
  'utf8'
);

const GUARD = "vars.AWS_PENTEST_APPROVAL_REF != ''";

describe('Stage 7 AWS pentest approval guard (workflow)', () => {
  it('guards DAST active scan and rate-limit burst with AWS_PENTEST_APPROVAL_REF', () => {
    expect(deploy.jobs['security-dast-active-scan'].if).toBe(GUARD);
    expect(deploy.jobs['security-api-rate-limit-burst'].if).toBe(GUARD);
  });

  it('does not add a second skip condition when the approval var is set', () => {
    for (const jobName of [
      'security-dast-active-scan',
      'security-api-rate-limit-burst',
    ]) {
      const condition = String(deploy.jobs[jobName].if);
      expect(condition).not.toContain('always()');
      expect(condition).not.toContain('false');
    }
  });

  it('tints stage7-security-complete when the guarded jobs are skipped', () => {
    const skipped = { result: 'skipped' };
    const problematic = evaluateStageAggregator({
      mode: 'stage7-security',
      needs: {
        'security-dast-active-scan': skipped,
        'security-api-authz-ab': skipped,
        'security-api-rate-limit-burst': skipped,
      },
      event: 'push',
    });
    expect(problematic).toEqual([
      'security-dast-active-scan: skipped',
      'security-api-authz-ab: skipped',
      'security-api-rate-limit-burst: skipped',
    ]);
  });

  it('passes stage7-security-complete when the approval var is set and jobs succeed', () => {
    const success = { result: 'success' };
    const problematic = evaluateStageAggregator({
      mode: 'stage7-security',
      needs: {
        'security-dast-active-scan': success,
        'security-api-authz-ab': success,
        'security-api-rate-limit-burst': success,
      },
      event: 'push',
    });
    expect(problematic).toEqual([]);
  });
});

describe('Stage 7 AWS pentest approval guard (documentation)', () => {
  it('documents the AWS precondition in the Stage 7 SECURITY box and DAST rule', () => {
    expect(pipelineDoc).toContain('Precondición AWS');
    expect(pipelineDoc).toContain('Simulated Events');
    expect(pipelineDoc).toContain(
      'aws.amazon.com/security/penetration-testing'
    );
  });

  it('cites the AWS pen-test policy in the Stage 7.3 claims table', () => {
    const sectionStart = pipelineDoc.indexOf(
      '#### API Security Testing — BOLA/BFLA + rate-limit'
    );
    expect(sectionStart).toBeGreaterThan(-1);
    const sectionEnd = pipelineDoc.indexOf(
      '#### Cloud Posture — Prowler',
      sectionStart
    );
    const section = pipelineDoc.slice(sectionStart, sectionEnd);
    expect(section).toContain(
      '| DAST activo y ráfaga requieren aprobación AWS'
    );
    expect(section).toContain('AWS Penetration Testing');
  });

  it('lists AWS_PENTEST_APPROVAL_REF in the required variables documentation', () => {
    expect(securityDoc).toContain('vars.AWS_PENTEST_APPROVAL_REF');
    expect(securityDoc).toContain('Variables requeridas (Stage 7 SECURITY)');
  });
});
