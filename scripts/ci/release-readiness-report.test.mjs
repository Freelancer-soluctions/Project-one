import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  buildAcceptanceSummary,
  buildWaiverRegister,
  evaluateReadiness,
  evaluateWaiverExpiry,
  loadWaivers,
  sha256,
  verifyManifestFile,
  verifyReadinessFile,
  writeReadinessEvidence,
} from './release-readiness-report.mjs';

const deploy = parse(
  readFileSync(
    new URL('../../.github/workflows/deploy.yml', import.meta.url),
    'utf8'
  )
);

const metadata = {
  generatedAt: '2026-12-16T10:00:00.000Z',
  commitSha: 'abc1234',
  imageDigest: 'sha256:deadbeef',
  runId: '999',
  runUrl: 'https://github.com/org/repo/actions/runs/999',
  serverUrl: 'https://github.com',
  repository: 'org/repo',
  environment: 'staging',
  author: 'author-user',
};

const successJobs = [
  'Stage 7: Smoke Journeys',
  'Stage 7: E2E Regression',
  'Stage 7: Acceptance Record',
  'Stage 7 Testing Complete',
  'Stage 7 Acceptance Complete',
  'Stage 7: DAST Active Scan (ZAP AF)',
  'Stage 7: API Security Authz A/B (BOLA/BFLA)',
  'Stage 7: API Rate-Limit Burst (k6)',
  'Stage 7 Security Complete',
  'Stage 7: Accessibility Audit (WCAG 2.1 AA)',
  'Stage 7 Quality Complete',
  'Stage 7 Complete',
].map((name) => ({
  name,
  conclusion: 'success',
  html_url: `https://github.com/org/repo/actions/runs/999/job/${encodeURIComponent(name)}`,
}));

describe('Stage 7 release readiness verdict', () => {
  it('returns PASS only when stage7-complete and all categories pass', () => {
    const report = evaluateReadiness({
      jobs: successJobs,
      needs: { 'stage7-complete': { result: 'success' } },
      metadata,
    });
    expect(report.verdict).toBe('PASS');
    expect(report.categories.functional.result).toBe('PASS');
    expect(report.categories.security.result).toBe('PASS');
    expect(report.categories.quality.result).toBe('PASS');
    expect(report.reasons).toEqual([]);
  });

  it('returns FAIL when any gate fails even with if: always() report', () => {
    const jobs = successJobs.map((job) =>
      job.name === 'Stage 7 Security Complete'
        ? { ...job, conclusion: 'failure' }
        : job
    );
    const report = evaluateReadiness({
      jobs,
      needs: { 'stage7-complete': { result: 'failure' } },
      metadata,
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.categories.functional.result).toBe('PASS');
    expect(report.categories.security.result).toBe('FAIL');
    expect(report.reasons.join(' ')).toContain('stage7-complete: failure');
    expect(report.reasons.join(' ')).toContain('Security');
  });

  it('marks a category NOT RUN when its jobs never ran, overall FAIL', () => {
    const jobs = successJobs.filter(
      (job) =>
        !job.name.toLowerCase().includes('quality') &&
        !job.name.toLowerCase().includes('accessibility')
    );
    const report = evaluateReadiness({
      jobs,
      needs: { 'stage7-complete': { result: 'success' } },
      metadata,
    });
    expect(report.categories.quality.result).toBe('NOT RUN');
    expect(report.verdict).toBe('FAIL');
  });
});

describe('Stage 7 release readiness evidence files', () => {
  it('writes readiness, summary with links, waiver register and SHA-256 manifest', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'readiness-'));
    const result = writeReadinessEvidence({
      jobs: successJobs,
      needs: { 'stage7-complete': { result: 'success' } },
      waivers: [
        {
          id: 'W-1',
          type: 'a11y-fingerprint',
          description: 'Known contrast issue',
          owner: 'frontend-team',
          deadline: '2027-03-31',
          reason: 'Baseline accepted',
          created: '2026-12-01',
        },
      ],
      quarantineEntries: [
        {
          test: 'flaky test',
          file: 'apps/server/x.test.js',
          date: '2026-12-01',
          reason: 'under investigation',
          owner: 'backend-team',
        },
      ],
      baseline: {
        violations: [
          { fingerprint: '/signIn::color-contrast::p', rule: 'color-contrast' },
        ],
      },
      acceptanceRecord: {
        complete: true,
        automated: { requirements: [{ covered: true, passed: true }] },
        manual: {
          approvedBy: 'reviewer',
          approvedAt: '2026-12-15T10:00:00.000Z',
        },
        missing: [],
      },
      outDir,
      metadata,
      generatedAt: metadata.generatedAt,
    });

    const readiness = JSON.parse(fs.readFileSync(result.readinessPath, 'utf8'));
    expect(readiness.verdict).toBe('PASS');
    expect(readiness.generatedAt).toBe(metadata.generatedAt);
    expect(readiness.categories.functional).toBeTruthy();
    expect(readiness.categories.security).toBeTruthy();
    expect(readiness.categories.quality).toBeTruthy();
    expect(result.summary).toContain(metadata.runUrl);
    expect(result.summary).toContain(
      'https://github.com/org/repo/actions/runs/999/job/'
    );
    expect(result.summary).toContain('Cloud posture (Prowler)');
    expect(result.summary).toContain('scheduled-security.yml');
    expect(result.summary).toContain('SoD exception: none');

    const manifest = JSON.parse(fs.readFileSync(result.manifestPath, 'utf8'));
    expect(manifest.commitSha).toBe('abc1234');
    expect(manifest.imageDigest).toBe('sha256:deadbeef');
    expect(manifest.runId).toBe('999');
    expect(manifest.environment).toBe('staging');
    expect(manifest.date).toBe(metadata.generatedAt);
    expect(manifest.signed).toBe(false);
    expect('signature' in manifest).toBe(false);
    expect(manifest.files.map((f) => f.path)).toEqual([
      'readiness.json',
      'release-readiness-summary.md',
      'waiver-register.json',
    ]);
    for (const file of manifest.files) {
      const actual = sha256(fs.readFileSync(path.join(outDir, file.path)));
      expect(actual).toBe(file.sha256);
    }
    expect(verifyManifestFile(result.manifestPath)).toEqual([]);
    expect(verifyReadinessFile(result.readinessPath)).toEqual([]);

    const register = JSON.parse(
      fs.readFileSync(path.join(outDir, 'waiver-register.json'), 'utf8')
    );
    expect(register.entries.map((e) => e.type)).toEqual([
      'a11y-fingerprint',
      'quarantined-test',
    ]);
    for (const entry of register.entries) {
      expect(entry.owner).toBeTruthy();
      expect(entry.deadline).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(entry.reason).toBeTruthy();
    }
    expect(register.references.a11y.fingerprints).toEqual([
      '/signIn::color-contrast::p',
    ]);
    expect(register.references.dast.artifact).toContain('999');
    expect(register.references.quarantinedTests[0].owner).toBe('backend-team');
  });

  it('detects tampering in manifest SHA-256 verification', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'readiness-'));
    const result = writeReadinessEvidence({
      jobs: successJobs,
      needs: { 'stage7-complete': { result: 'success' } },
      outDir,
      metadata,
      generatedAt: metadata.generatedAt,
    });
    fs.appendFileSync(result.readinessPath, '\n');
    expect(verifyManifestFile(result.manifestPath).join(' ')).toContain(
      'SHA-256 mismatch'
    );
  });
});

describe('Stage 7 waiver register and acceptance record consumption', () => {
  it('fails closed on waivers without owner, deadline or reason', () => {
    expect(() =>
      loadWaivers({
        waivers: [{ id: 'W-1', type: 'dast-finding', description: 'x' }],
      })
    ).toThrow(/owner/);
  });

  it('consumes the SoD exception from the acceptance record without duplication', () => {
    const record = {
      complete: true,
      automated: { requirements: [{ covered: true, passed: true }] },
      manual: {
        approvedBy: 'author-user',
        approvedAt: '2026-12-15T10:00:00.000Z',
      },
      sodException: {
        id: 'sod-1',
        type: 'sod-exception',
        description: 'Approver is author',
        owner: 'author-user',
        deadline: '2027-01-15',
        reason: 'AC-5 exception accepted',
        created: '2026-12-15',
      },
    };
    const acceptance = buildAcceptanceSummary(record, {
      author: 'author-user',
      runId: '999',
    });
    expect(acceptance.sodException.id).toBe('sod-1');
    const register = buildWaiverRegister({
      acceptanceRecord: record,
      runId: '999',
    });
    const sodEntries = register.entries.filter(
      (e) => e.type === 'sod-exception'
    );
    expect(sodEntries).toHaveLength(1);
    expect(sodEntries[0].owner).toBe('author-user');
    expect(sodEntries[0].deadline).toBe('2027-01-15');
    expect(sodEntries[0].reason).toBe('AC-5 exception accepted');
  });

  it('records a SoD exception when approver equals author and none exists', () => {
    const acceptance = buildAcceptanceSummary(
      {
        complete: true,
        automated: { requirements: [] },
        manual: {
          approvedBy: 'same-person',
          approvedAt: '2026-12-15T10:00:00.000Z',
        },
      },
      { author: 'same-person', runId: '999', date: '2026-12-16' }
    );
    expect(acceptance.sodException).toMatchObject({
      owner: 'same-person',
      deadline: '2027-03-16',
    });
    expect(acceptance.sodException.reason).toContain('AC-5');
    expect(acceptance.sodException.created).toBe('2026-12-16');
  });
});

describe('Stage 7 release readiness workflow wiring', () => {
  const job = deploy.jobs['governance-release-readiness-report'];
  const workflowText = JSON.stringify(deploy);

  it('runs after stage7-complete with if: always() and blocking fail-closed verdict', () => {
    expect(job).toBeTruthy();
    expect(job.needs).toEqual(expect.arrayContaining(['stage7-complete']));
    expect(job.if).toContain('always()');
    expect(workflowText).toContain('release-readiness-report.mjs');
    expect(workflowText).toContain('--jobs stage7-jobs.json');
    expect(workflowText).toContain('--verify-readiness');
    expect(workflowText).toContain('--verify-manifest');
  });

  it('follows workflow security conventions', () => {
    const harden = job.steps.find(
      (step) =>
        step.uses && step.uses.startsWith('step-security/harden-runner@')
    );
    expect(harden).toBeTruthy();
    expect(harden.uses).toMatch(/@[0-9a-f]{40}/);
    const checkout = job.steps.find(
      (step) => step.uses && step.uses.startsWith('actions/checkout@')
    );
    expect(checkout.with['persist-credentials']).toBe(false);
    expect(job.permissions).toEqual({ contents: 'read', actions: 'read' });
    expect(job['timeout-minutes']).toBeGreaterThan(0);
    for (const step of job.steps) {
      if (step.uses && step.uses.startsWith('actions/download-artifact@')) {
        expect(step.uses).toMatch(/@[0-9a-f]{40}/);
      }
    }
  });

  it('uploads evidence artifact with 90-day retention always', () => {
    const upload = job.steps.find(
      (step) => step.uses && step.uses.startsWith('actions/upload-artifact@')
    );
    expect(upload).toBeTruthy();
    expect(upload.if).toContain('always()');
    expect(upload.with.name).toBe(
      'evidence-release-readiness-${{ github.run_id }}'
    );
    expect(upload.with['retention-days']).toBe(90);
    expect(upload.uses).toMatch(/@[0-9a-f]{40}/);
    expect(workflowText).toContain('acceptance-record-${{ github.run_id }}');
    expect(workflowText).toContain('evidence-*-${{ github.run_id }}');
  });

  it('delivers readiness evidence to Stage 9 deploy-production', () => {
    const production = deploy.jobs['deploy-production'];
    expect(production.needs).toContain('governance-release-readiness-report');
    expect(JSON.stringify(production)).toContain(
      'evidence-release-readiness-${{ github.run_id }}'
    );
    expect(JSON.stringify(production)).toContain('--verify-readiness');
  });

  it('consumes the security gate through the readiness chain (DAST/BOLA failure blocks production)', () => {
    // Cadena workflow: deploy-production -> readiness -> stage7-complete -> stage7-security-complete.
    expect(deploy.jobs['deploy-production'].needs).toContain(
      'governance-release-readiness-report'
    );
    expect(deploy.jobs['governance-release-readiness-report'].needs).toContain(
      'stage7-complete'
    );
    expect(deploy.jobs['stage7-complete'].needs).toContain(
      'stage7-security-complete'
    );
    expect(deploy.jobs['stage7-security-complete'].needs).toEqual(
      expect.arrayContaining([
        'security-dast-active-scan',
        'security-api-authz-ab',
      ])
    );

    // Un fallo de DAST o BOLA/BFLA en Stage 7 hace FAIL el veredicto de readiness.
    const dastFailed = successJobs.map((job) =>
      job.name === 'Stage 7: DAST Active Scan (ZAP AF)'
        ? { ...job, conclusion: 'failure' }
        : job
    );
    const report = evaluateReadiness({
      jobs: dastFailed,
      needs: { 'stage7-complete': { result: 'failure' } },
      metadata,
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.categories.security.result).toBe('FAIL');

    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'readiness-block-'));
    const readinessPath = path.join(outDir, 'readiness.json');
    fs.writeFileSync(readinessPath, JSON.stringify(report, null, 2));
    expect(verifyReadinessFile(readinessPath).join(' ')).toContain(
      'verdict es FAIL'
    );
    fs.rmSync(outDir, { recursive: true, force: true });
  });

  it('ships docs/quality/waivers.json with the waiver schema file', () => {
    const waivers = JSON.parse(
      readFileSync(
        new URL('../../docs/quality/waivers.json', import.meta.url),
        'utf8'
      )
    );
    expect(Array.isArray(waivers.waivers)).toBe(true);
  });
});

describe('cd-stage9-waiver-expiry: waiver vencido bloquea (fail-closed)', () => {
  const waiver = (deadline) => ({
    id: 'W-1',
    type: 'dast-finding',
    description: 'Accepted finding',
    owner: 'security-team',
    deadline,
    reason: 'Risk accepted',
    created: '2026-11-01',
  });

  it('evaluateWaiverExpiry: expired waiver fails; valid waiver passes; deadline == today is valid', () => {
    const expired = evaluateWaiverExpiry([waiver('2026-12-01')], {
      today: '2026-12-18',
    });
    expect(expired.ok).toBe(false);
    expect(expired.expired).toEqual([
      { id: 'W-1', deadline: '2026-12-01', daysExpired: 17 },
    ]);
    expect(expired.errors.join(' ')).toContain('vencido');

    const valid = evaluateWaiverExpiry([waiver('2027-01-31')], {
      today: '2026-12-18',
    });
    expect(valid.ok).toBe(true);
    expect(valid.expired).toEqual([]);
    expect(valid.valid).toEqual([{ id: 'W-1', deadline: '2027-01-31' }]);

    const today = evaluateWaiverExpiry([waiver('2026-12-18')], {
      today: '2026-12-18',
    });
    expect(today.ok).toBe(true);
  });

  it('evaluateWaiverExpiry fails closed on missing/invalid deadline or invalid today', () => {
    const missing = evaluateWaiverExpiry([{ id: 'W-2' }], {
      today: '2026-12-18',
    });
    expect(missing.ok).toBe(false);
    expect(missing.errors.join(' ')).toContain('deadline');
    expect(
      evaluateWaiverExpiry([], { today: '18/12/2026' }).errors.join(' ')
    ).toContain('fecha de referencia inválida');
  });

  it('writeReadinessEvidence: expired waiver flips readiness verdict to FAIL and is recorded', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'readiness-expired-'));
    const result = writeReadinessEvidence({
      jobs: successJobs,
      needs: { 'stage7-complete': { result: 'success' } },
      waivers: [waiver('2026-12-01')],
      outDir,
      metadata,
      generatedAt: '2026-12-18T10:00:00.000Z',
    });
    expect(result.report.verdict).toBe('FAIL');
    expect(result.report.reasons.join(' ')).toContain('vencido');
    expect(result.report.waiversExpiry.ok).toBe(false);
    expect(result.register.expiry.ok).toBe(false);
    const readiness = JSON.parse(fs.readFileSync(result.readinessPath, 'utf8'));
    expect(readiness.verdict).toBe('FAIL');
    expect(readiness.waiversExpiry.expired).toHaveLength(1);
    expect(result.summary).toContain('vencido');
    expect(
      verifyReadinessFile(result.readinessPath, { today: '2026-12-18' }).join(
        ' '
      )
    ).toContain('vencido');
    fs.rmSync(outDir, { recursive: true, force: true });
  });

  it('writeReadinessEvidence: valid waiver stays PASS and verify checks the register against today', () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'readiness-valid-'));
    const result = writeReadinessEvidence({
      jobs: successJobs,
      needs: { 'stage7-complete': { result: 'success' } },
      waivers: [waiver('2027-01-31')],
      outDir,
      metadata,
      generatedAt: '2026-12-18T10:00:00.000Z',
    });
    expect(result.report.verdict).toBe('PASS');
    expect(result.report.waiversExpiry.ok).toBe(true);
    expect(
      verifyReadinessFile(result.readinessPath, { today: '2026-12-18' })
    ).toEqual([]);
    // El mismo register, verificado tras su deadline, bloquea (fail-closed).
    expect(
      verifyReadinessFile(result.readinessPath, { today: '2027-02-01' }).join(
        ' '
      )
    ).toContain('vencido');
    fs.rmSync(outDir, { recursive: true, force: true });
  });
});
