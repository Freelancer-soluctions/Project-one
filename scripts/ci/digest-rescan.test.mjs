import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  assertDigestRef,
  budgetEntry,
  CROSS_STAGE_MONTHLY_BUDGET_MINUTES,
  computeRescanBudget,
  normalizeImageRefs,
  RESCAN_MINUTES_PER_RUN,
} from './digest-rescan.mjs';

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const workflow = readFileSync(
  path.join(REPO_ROOT, '.github/workflows/trivy-digest-daily.yml'),
  'utf8'
);

const DIGEST_A = `sha256:${'a'.repeat(64)}`;
const DIGEST_B = `sha256:${'b'.repeat(64)}`;
const REF_A = `123456789012.dkr.ecr.us-east-1.amazonaws.com/project-one-server@${DIGEST_A}`;
const REF_B = `123456789012.dkr.ecr.us-east-1.amazonaws.com/project-one-server@${DIGEST_B}`;

describe('digest-rescan image refs', () => {
  it('accepts digest-pinned refs', () => {
    expect(assertDigestRef(REF_A)).toBe(REF_A);
  });

  it('rejects tags and malformed digests (fail-closed)', () => {
    expect(() => assertDigestRef('repo/project-one-server:latest')).toThrow(
      'no fijada por digest'
    );
    expect(() => assertDigestRef('repo/project-one-server@sha256:abc')).toThrow(
      'no fijada por digest'
    );
    expect(() => assertDigestRef('')).toThrow('no fijada por digest');
  });

  it('normalizes, splits and deduplicates refs', () => {
    expect(normalizeImageRefs(`${REF_A}\n${REF_B}, ${REF_A}`)).toEqual([
      REF_A,
      REF_B,
    ]);
    expect(() => normalizeImageRefs('')).toThrow('no hay image refs');
  });
});

describe('digest-rescan cadence and budget', () => {
  it('counts the daily cron as ~5 min/day and ~150 min/month', () => {
    const budget = computeRescanBudget({ workflowText: workflow });
    expect(budget.cron).toBe('0 3 * * *');
    expect(budget.runsPerDay).toBe(1);
    expect(budget.minutesPerDay).toBe(5);
    expect(budget.minutesPerMonth).toBe(150);
    expect(budget.withinBudget).toBe(true);
    expect(budget.minutesPerMonth).toBeLessThanOrEqual(
      CROSS_STAGE_MONTHLY_BUDGET_MINUTES
    );
  });

  it('exposes a budget entry for ci-budget-cross-stage', () => {
    expect(budgetEntry()).toEqual({
      job: 'trivy-digest-daily',
      cron: '0 3 * * *',
      runsPerDay: 1,
      minutesPerRun: RESCAN_MINUTES_PER_RUN,
      minutesPerDay: 5,
      minutesPerMonth: 150,
    });
  });

  it('fails closed when the workflow has no cron', () => {
    expect(() => computeRescanBudget({ workflowText: 'name: x' })).toThrow(
      'cron no declarado'
    );
  });
});

describe('trivy-digest-daily workflow wiring', () => {
  it('runs daily with workflow_dispatch', () => {
    expect(workflow).toMatch(/^ {2}schedule:\s*$/m);
    expect(workflow).toMatch(/^\s*-\s*cron:\s*'0 3 \* \* \*'\s*$/m);
    expect(workflow).toMatch(/^ {2}workflow_dispatch:\s*$/m);
    expect(workflow).toContain('150 min/mes');
    expect(workflow).toContain('ci-budget-cross-stage');
  });

  it('scans deployed digests from staging and production ECS services', () => {
    expect(workflow).toContain('project-one-staging');
    expect(workflow).toContain('project-one-prod');
    expect(workflow).toContain('aws ecs describe-services');
    expect(workflow).toContain('aws ecs describe-task-definition');
    expect(workflow).toContain('digest-rescan.mjs --check-ref');
  });

  it('runs Trivy HIGH/CRITICAL blocking on digest-pinned refs', () => {
    expect(workflow).toContain(
      'aquasecurity/trivy-action@ed142fd0673e97e23eac54620cfb913e5ce36c25'
    );
    expect(workflow).toContain("severity: 'HIGH,CRITICAL'");
    expect(workflow).toContain("exit-code: '1'");
    expect(workflow).toContain("scan-type: 'image'");
    const refs = [...workflow.matchAll(/image-ref:\s*(.+)$/gm)].map((match) =>
      match[1].trim()
    );
    expect(refs).toEqual([
      '${{ steps.digests.outputs.staging-ref }}',
      '${{ steps.digests.outputs.prod-ref }}',
    ]);
  });

  it('uploads rescan evidence always with 90 days retention', () => {
    expect(workflow).toMatch(
      /name: Upload rescan evidence\s+if: always\(\)\s+uses: actions\/upload-artifact@/
    );
    expect(workflow).toContain('evidence-trivy-digest-daily-');
    expect(workflow).toContain('retention-days: 90');
  });

  it('fails closed without AWS role or account id', () => {
    expect(workflow).toContain('vars.AWS_ROLE_ARN no configurado');
    expect(workflow).toContain('vars.AWS_ACCOUNT_ID no configurado');
    expect(workflow).toMatch(/^ {6}id-token: write\s*$/m);
  });
});
