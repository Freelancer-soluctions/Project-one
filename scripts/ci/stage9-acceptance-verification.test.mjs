import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_AGE_DAYS,
  HOTFIX_POST_REVIEW_BUSINESS_DAYS,
  addBusinessDays,
  evaluateAcceptanceVerification,
  evaluateWaivers,
  sha256File,
} from './stage9-acceptance-verification.mjs';
import { evaluateStageAggregator } from './stage-aggregator-verdict.mjs';

const CLI = fileURLToPath(
  new URL('./stage9-acceptance-verification.mjs', import.meta.url)
);
const deployWorkflow = parse(
  readFileSync(
    new URL('../../.github/workflows/deploy.yml', import.meta.url),
    'utf8'
  )
);

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function makeRecord(overrides = {}) {
  const base = {
    version: 1,
    kind: 'stage7-acceptance-record',
    generatedAt: '2026-12-15T11:00:00.000Z',
    criteriaDefinedAt: '2026-12-10T09:00:00.000Z',
    complete: true,
    status: 'approved',
    automated: {
      total: 2,
      requirements: [
        {
          id: 'RN-AUTH-001',
          description: 'login',
          covered: true,
          passed: true,
          tests: ['login @RN-AUTH-001'],
        },
        {
          id: 'RN-ORD-009',
          description: 'orders',
          covered: true,
          passed: true,
          tests: ['orders @RN-ORD-009'],
        },
      ],
    },
    manual: {
      approvedBy: 'qa.stakeholder@example.com',
      approvedAt: '2026-12-15T10:00:00.000Z',
      checklist: [
        { id: 'manual.login', checked: true },
        { id: 'manual.orders', checked: true },
      ],
      approver: 'qa.stakeholder@example.com',
      approver_actor: 'release-bot',
      timestamp: '2026-12-15T10:00:00.000Z',
    },
    author: 'dev-author',
    sodException: null,
    missing: [],
  };
  return { ...base, ...overrides };
}

function setupArtifact({
  record = makeRecord(),
  waivers = { version: 1, kind: 'stage7-waiver-register', entries: [] },
  extraFiles = {},
  manifestOverrides = {},
  includeRecordInManifest = true,
} = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stage9-accept-'));
  createdDirs.push(dir);
  const recordPath = path.join(dir, 'acceptance-record.json');
  const waiverPath = path.join(dir, 'waiver-register.json');
  const manifestPath = path.join(dir, 'evidence-manifest.json');
  fs.writeFileSync(recordPath, JSON.stringify(record, null, 2));
  fs.writeFileSync(waiverPath, JSON.stringify(waivers, null, 2));

  const fileMap = {
    'docs/quality/uat-signoff.json': JSON.stringify({
      approvedBy: record.manual?.approvedBy ?? '',
    }),
    'e2e/uat/uat-requirements.json': JSON.stringify({
      requirements: record.automated?.requirements ?? [],
    }),
    ...extraFiles,
  };
  const manifestFiles = [];
  if (includeRecordInManifest) {
    manifestFiles.push({
      path: 'acceptance-record.json',
      sha256: sha256File(recordPath),
    });
  }
  for (const [rel, content] of Object.entries(fileMap)) {
    const target = path.join(dir, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
    manifestFiles.push({ path: rel, sha256: sha256File(target) });
  }
  const manifest = {
    version: 1,
    kind: 'stage7-evidence-manifest',
    commitSha: 'abc123def',
    imageDigest: 'sha256:deadbeef',
    runId: '12345',
    environment: 'staging',
    date: '2026-12-15T11:05:00.000Z',
    files: manifestFiles,
    ...manifestOverrides,
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  return { dir, recordPath, waiverPath, manifestPath, record };
}

function verify(artifact, overrides = {}) {
  return evaluateAcceptanceVerification({
    record: JSON.parse(fs.readFileSync(artifact.recordPath, 'utf8')),
    manifest: JSON.parse(fs.readFileSync(artifact.manifestPath, 'utf8')),
    waivers: JSON.parse(fs.readFileSync(artifact.waiverPath, 'utf8')),
    recordPath: artifact.recordPath,
    manifestPath: artifact.manifestPath,
    waiversPath: artifact.waiverPath,
    candidateCommit: 'abc123def',
    candidateDigest: 'sha256:deadbeef',
    maxAgeDays: 30,
    today: '2026-12-18',
    ...overrides,
  });
}

function runCli(args) {
  try {
    const stdout = execFileSync(process.execPath, [CLI, ...args], {
      stdio: 'pipe',
    });
    return { code: 0, output: stdout.toString() };
  } catch (error) {
    return {
      code: error.status,
      output: `${error.stdout?.toString() ?? ''}${error.stderr?.toString() ?? ''}`,
    };
  }
}

function cliArgs(artifact, outPath, extra = []) {
  return [
    '--record',
    artifact.recordPath,
    '--manifest',
    artifact.manifestPath,
    '--waivers',
    artifact.waiverPath,
    '--candidate-commit',
    'abc123def',
    '--candidate-digest',
    'sha256:deadbeef',
    '--max-age-days',
    '30',
    '--today',
    '2026-12-18',
    '--out',
    outPath,
    ...extra,
  ];
}

describe('helpers', () => {
  it('adds business days skipping weekends (5 business days design, configurable)', () => {
    expect(HOTFIX_POST_REVIEW_BUSINESS_DAYS).toBe(5);
    expect(DEFAULT_MAX_AGE_DAYS).toBe(30);
    // Friday + 5 business days -> next Friday
    expect(addBusinessDays('2026-01-16', 5)).toBe('2026-01-23');
    // Monday + 5 business days -> next Monday
    expect(addBusinessDays('2026-01-19', 5)).toBe('2026-01-26');
    // Tuesday 2026-12-15 + 5 business days -> Tuesday 2026-12-22
    expect(addBusinessDays('2026-12-15', 5)).toBe('2026-12-22');
    expect(addBusinessDays('not-a-date', 5)).toBeNull();
  });

  it('evaluateWaivers flags expired waivers, accepts valid ones and fails closed without register', () => {
    const expired = evaluateWaivers(
      {
        kind: 'stage7-waiver-register',
        entries: [{ id: 'w-1', deadline: '2026-12-17', owner: 'o' }],
      },
      { today: '2026-12-18' }
    );
    expect(expired.ok).toBe(false);
    expect(expired.errors.join(' ')).toContain('vencido');
    expect(expired.expired).toHaveLength(1);

    const valid = evaluateWaivers(
      { entries: [{ id: 'w-2', deadline: '2026-12-18' }] },
      { today: '2026-12-18' }
    );
    expect(valid.ok).toBe(true);

    expect(
      evaluateWaivers(null, { today: '2026-12-18' }).errors.join(' ')
    ).toContain('registro de waivers ausente');
  });
});

describe('Stage 9 acceptance verification: integrity + availability', () => {
  it('passes with a valid record and verifies manifest hashes (task 4.1 smoke)', () => {
    const artifact = setupArtifact();
    const result = verify(artifact);
    expect(result.verdict).toBe('PASS');
    expect(result.reasons).toEqual([]);
    expect(result.checks.integrity.ok).toBe(true);
    expect(result.checks.integrity.files).toHaveLength(3);
    expect(result.reference).toMatchObject({
      record: 'acceptance-record.json',
      recordKind: 'stage7-acceptance-record',
      commit: 'abc123def',
      digest: 'sha256:deadbeef',
      approvedBy: 'qa.stakeholder@example.com',
      manifestSha256: sha256File(artifact.manifestPath),
      recordRetained: true,
    });
  });

  it('fails when a file hash differs from the manifest and reports the diff', () => {
    const artifact = setupArtifact();
    fs.writeFileSync(
      path.join(artifact.dir, 'docs/quality/uat-signoff.json'),
      JSON.stringify({ approvedBy: 'tampered' })
    );
    const result = verify(artifact);
    expect(result.verdict).toBe('FAIL');
    expect(result.checks.integrity.ok).toBe(false);
    const reason = result.reasons.join(' ');
    expect(reason).toContain('SHA-256 mismatch');
    expect(reason).toContain('docs/quality/uat-signoff.json');
    expect(reason).toContain('esperado');
    expect(reason).toContain('actual');
  });

  it('fails when a file listed in the manifest is missing', () => {
    const artifact = setupArtifact();
    fs.rmSync(path.join(artifact.dir, 'docs/quality/uat-signoff.json'));
    const result = verify(artifact);
    expect(result.verdict).toBe('FAIL');
    expect(result.checks.integrity.ok).toBe(false);
    expect(result.reasons.join(' ')).toContain(
      'archivo de evidencia ausente: docs/quality/uat-signoff.json'
    );
  });

  it('fails closed when the acceptance record is not covered by the manifest', () => {
    const artifact = setupArtifact({ includeRecordInManifest: false });
    const result = verify(artifact);
    expect(result.verdict).toBe('FAIL');
    expect(result.reasons.join(' ')).toContain(
      'acceptance-record.json no incluido en el manifiesto'
    );
  });

  it('fails with artifact expired when the artifact is no longer downloadable', () => {
    const artifact = setupArtifact();
    const result = verify(artifact, { artifactAvailable: false });
    expect(result.verdict).toBe('FAIL');
    expect(result.checks.availability.ok).toBe(false);
    expect(result.reasons.join(' ')).toContain('artifact expired');

    const missingRecord = path.join(artifact.dir, 'missing-record.json');
    const missing = evaluateAcceptanceVerification({
      record: null,
      manifest: JSON.parse(fs.readFileSync(artifact.manifestPath, 'utf8')),
      waivers: { entries: [] },
      recordPath: missingRecord,
      manifestPath: artifact.manifestPath,
      candidateCommit: 'abc123def',
      candidateDigest: 'sha256:deadbeef',
      today: '2026-12-18',
    });
    expect(missing.verdict).toBe('FAIL');
    expect(missing.reasons.join(' ')).toContain('artifact expired');
  });

  it('verifies the manifest own digest when present or expected', () => {
    const artifact = setupArtifact();
    expect(
      verify(artifact, { expectedManifestDigest: 'deadbeef' }).verdict
    ).toBe('FAIL');
    expect(
      verify(artifact, {
        expectedManifestDigest: sha256File(artifact.manifestPath),
      }).verdict
    ).toBe('PASS');

    const withDigest = setupArtifact({
      manifestOverrides: { digest: 'not-the-sha' },
    });
    const result = verify(withDigest);
    expect(result.verdict).toBe('FAIL');
    expect(result.reasons.join(' ')).toContain('digest del manifiesto');
  });
});

describe('Stage 9 acceptance verification: exact link + validity', () => {
  it('fails when candidate commit or digest differs', () => {
    const artifact = setupArtifact();
    const commit = verify(artifact, { candidateCommit: 'other-commit' });
    expect(commit.verdict).toBe('FAIL');
    expect(commit.checks.link.ok).toBe(false);
    expect(commit.reasons.join(' ')).toContain('commit distinto');

    const digest = verify(artifact, { candidateDigest: 'sha256:other' });
    expect(digest.verdict).toBe('FAIL');
    expect(digest.reasons.join(' ')).toContain('digest distinto');

    const missing = verify(artifact, {
      candidateCommit: '',
      candidateDigest: '',
    });
    expect(missing.verdict).toBe('FAIL');
    expect(missing.reasons.join(' ')).toContain('candidate commit ausente');
    expect(missing.reasons.join(' ')).toContain('candidate digest ausente');
  });

  it('fails when the record exceeds the maximum age (30 days default)', () => {
    const artifact = setupArtifact();
    const old = verify(artifact, { today: '2027-01-20' });
    expect(old.verdict).toBe('FAIL');
    expect(old.checks.validity.ok).toBe(false);
    expect(old.reasons.join(' ')).toContain('vencido por edad');

    const relaxed = verify(artifact, { today: '2027-01-20', maxAgeDays: 60 });
    expect(relaxed.verdict).toBe('PASS');
  });
});

describe('Stage 9 acceptance verification: completeness, waivers, SoD, rejection', () => {
  it('fails with incomplete checklist or unsigned record', () => {
    const unchecked = setupArtifact({
      record: makeRecord({
        manual: {
          ...makeRecord().manual,
          checklist: [{ id: 'manual.login', checked: false }],
        },
      }),
    });
    const uncheckedResult = verify(unchecked);
    expect(uncheckedResult.verdict).toBe('FAIL');
    expect(uncheckedResult.checks.completeness.ok).toBe(false);
    expect(uncheckedResult.reasons.join(' ')).toContain('sin marcar');

    const unsigned = setupArtifact({
      record: makeRecord({
        complete: false,
        manual: {
          ...makeRecord().manual,
          approvedBy: '',
          approver: '',
          approvedAt: '',
        },
      }),
    });
    const unsignedResult = verify(unsigned);
    expect(unsignedResult.verdict).toBe('FAIL');
    const reasons = unsignedResult.reasons.join(' ');
    expect(reasons).toContain('aprobador no nombrado');
    expect(reasons).toContain('no firmado');
  });

  it('fails when pending items exist or acceptance criteria are missing/defined late', () => {
    const pending = setupArtifact({
      record: makeRecord({ missing: ['requisito RN-AUTH-001 sin test'] }),
    });
    expect(verify(pending).reasons.join(' ')).toContain('pendientes');

    const noCriteria = setupArtifact({
      record: makeRecord({
        automated: { total: 0, requirements: [] },
      }),
    });
    expect(verify(noCriteria).verdict).toBe('FAIL');
    expect(verify(noCriteria).reasons.join(' ')).toContain(
      'criterios de aceptación ausentes'
    );

    const badId = setupArtifact({
      record: makeRecord({
        automated: {
          total: 1,
          requirements: [
            { id: 'STORY-1', covered: true, passed: true, pending: true },
          ],
        },
      }),
    });
    const badIdReasons = verify(badId).reasons.join(' ');
    expect(badIdReasons).toContain('ID de requisito del PRD');
    expect(badIdReasons).toContain('pendiente');

    const late = setupArtifact({
      record: makeRecord({ criteriaDefinedAt: '2026-12-15T10:30:00.000Z' }),
    });
    expect(verify(late).reasons.join(' ')).toContain(
      'después de la aprobación'
    );

    const noTimestamp = setupArtifact({
      record: makeRecord({ criteriaDefinedAt: undefined }),
    });
    expect(verify(noTimestamp).reasons.join(' ')).toContain(
      'definición previa'
    );
  });

  it('fails when a waiver in the Stage 7 registry is expired', () => {
    const expired = setupArtifact({
      waivers: {
        version: 1,
        kind: 'stage7-waiver-register',
        entries: [
          {
            id: 'a11y-1',
            type: 'a11y-fingerprint',
            owner: 'o',
            deadline: '2026-12-01',
            reason: 'r',
          },
        ],
      },
    });
    const result = verify(expired);
    expect(result.verdict).toBe('FAIL');
    expect(result.checks.waivers.ok).toBe(false);
    expect(result.reasons.join(' ')).toContain('vencido');

    const valid = setupArtifact({
      waivers: {
        entries: [{ id: 'a11y-2', deadline: '2026-12-31', owner: 'o' }],
      },
    });
    expect(verify(valid).verdict).toBe('PASS');

    const noRegistry = setupArtifact();
    const missing = verify(noRegistry, { waivers: null, waiversPath: null });
    expect(missing.verdict).toBe('FAIL');
    expect(missing.reasons.join(' ')).toContain('registro de waivers ausente');
  });

  it('requires a registered SoD exception when approver equals author', () => {
    const same = makeRecord({
      author: 'qa.stakeholder@example.com',
    });
    const artifact = setupArtifact({ record: same });
    const result = verify(artifact);
    expect(result.verdict).toBe('FAIL');
    expect(result.checks.sod.approverIsAuthor).toBe(true);
    expect(result.reasons.join(' ')).toContain('excepción SoD');

    const withException = setupArtifact({
      record: makeRecord({
        author: 'qa.stakeholder@example.com',
        sodException: {
          id: 'sod-1',
          type: 'sod-exception',
          owner: 'cto@example.com',
          deadline: '2027-03-15',
          reason: 'AC-5 exception approved by CTO',
        },
      }),
    });
    expect(verify(withException).verdict).toBe('PASS');

    const badException = setupArtifact({
      record: makeRecord({
        author: 'qa.stakeholder@example.com',
        sodException: {
          id: 'sod-2',
          owner: 'cto@example.com',
          deadline: '2027-03-15',
          reason: '',
        },
      }),
    });
    const bad = verify(badException);
    expect(bad.verdict).toBe('FAIL');
    expect(bad.reasons.join(' ')).toContain('reason');
  });

  it('retains a rejected record and blocks', () => {
    const artifact = setupArtifact({
      record: makeRecord({ status: 'rejected' }),
    });
    const outPath = path.join(artifact.dir, 'verdict.json');
    const cli = runCli(cliArgs(artifact, outPath));
    expect(cli.code).toBe(1);
    const verdict = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    expect(verdict.verdict).toBe('FAIL');
    expect(verdict.checks.rejection.rejected).toBe(true);
    expect(verdict.reference.recordRetained).toBe(true);
    expect(verdict.reference.recordStatus).toBe('rejected');
    expect(verdict.reasons.join(' ')).toContain('record rejected');
    // El registro rechazado no se borra ni se sobrescribe.
    expect(fs.existsSync(artifact.recordPath)).toBe(true);
    expect(
      JSON.parse(fs.readFileSync(artifact.recordPath, 'utf8')).status
    ).toBe('rejected');
  });
});

describe('Stage 9 acceptance verification: hotfix path', () => {
  it('passes the reduced checklist and schedules post-review within 5 business days', () => {
    const artifact = setupArtifact({
      record: makeRecord({
        hotfix: {
          enabled: true,
          emergencyApprovedBy: 'cto@example.com',
          deployedAt: '2026-12-15',
        },
      }),
    });
    const result = verify(artifact);
    expect(result.verdict).toBe('PASS');
    expect(result.checks.hotfix.enabled).toBe(true);
    expect(result.checks.hotfix.ok).toBe(true);
    expect(result.checks.hotfix.emergencyApprovedBy).toBe('cto@example.com');
    expect(result.checks.hotfix.postReviewDue).toBe('2026-12-22');
    expect(result.checks.hotfix.overdue).toBe(false);
  });

  it('fails when the emergency approver is not named', () => {
    const artifact = setupArtifact({
      record: makeRecord({
        author: 'cto@example.com',
        hotfix: { enabled: true },
        manual: {
          ...makeRecord().manual,
          approvedBy: '',
          approver: '',
        },
        sodException: {
          id: 'sod-1',
          owner: 'owner@example.com',
          deadline: '2027-03-15',
          reason: 'exception',
        },
      }),
    });
    const result = verify(artifact);
    expect(result.verdict).toBe('FAIL');
    expect(result.checks.hotfix.ok).toBe(false);
    expect(result.reasons.join(' ')).toContain(
      'hotfix sin aprobación de emergencia nombrada'
    );
  });

  it('fails when post-review is overdue without a time-boxed waiver, passes with one', () => {
    const record = makeRecord({
      hotfix: {
        enabled: true,
        emergencyApprovedBy: 'cto@example.com',
        deployedAt: '2026-12-15',
      },
    });
    const artifact = setupArtifact({ record });
    const overdue = verify(artifact, { today: '2027-01-05' });
    expect(overdue.verdict).toBe('FAIL');
    expect(overdue.checks.hotfix.overdue).toBe(true);
    expect(overdue.reasons.join(' ')).toContain('post-revisión vencida');

    const waived = verify(artifact, {
      today: '2027-01-05',
      postReviewWaiverDeadline: '2027-01-10',
    });
    expect(waived.verdict).toBe('PASS');
    expect(waived.checks.hotfix.waivedUntil).toBe('2027-01-10');

    const completed = verify(artifact, {
      today: '2027-01-05',
      postReviewCompletedAt: '2026-12-21',
    });
    expect(completed.verdict).toBe('PASS');
    expect(completed.checks.hotfix.postReviewCompleted).toBe('2026-12-21');

    const late = verify(artifact, {
      today: '2027-01-05',
      postReviewCompletedAt: '2026-12-30',
    });
    expect(late.verdict).toBe('FAIL');
    expect(late.reasons.join(' ')).toContain('post-revisión vencida');
  });
});

describe('Stage 9 acceptance verification CLI + workflow wiring', () => {
  it('CLI emits PASS verdict + record reference for a valid record (exit 0)', () => {
    const artifact = setupArtifact();
    const outPath = path.join(artifact.dir, 'stage9-verification.json');
    const cli = runCli(cliArgs(artifact, outPath));
    expect(cli.code).toBe(0);
    const verdict = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    expect(verdict.kind).toBe('stage9-acceptance-verification');
    expect(verdict.verdict).toBe('PASS');
    expect(verdict.reference.record).toBe('acceptance-record.json');
    expect(verdict.reference.manifestSha256).toBe(
      sha256File(artifact.manifestPath)
    );
  });

  it('CLI fails closed with a manipulated record (exit 1)', () => {
    const artifact = setupArtifact();
    fs.writeFileSync(
      artifact.recordPath,
      JSON.stringify(makeRecord({ status: 'rejected' }), null, 2)
    );
    const outPath = path.join(artifact.dir, 'stage9-verification.json');
    const cli = runCli(cliArgs(artifact, outPath));
    expect(cli.code).toBe(1);
    const verdict = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    expect(verdict.verdict).toBe('FAIL');
    expect(verdict.reasons.join(' ')).toContain('SHA-256 mismatch');
    expect(verdict.reasons.join(' ')).toMatch(
      /record rejected|SHA-256 mismatch/
    );
  });

  it('CLI reports artifact expired when the record is missing (exit 1)', () => {
    const artifact = setupArtifact();
    const outPath = path.join(artifact.dir, 'stage9-verification.json');
    const args = cliArgs(artifact, outPath).map((value) =>
      value === artifact.recordPath
        ? path.join(artifact.dir, 'absent-record.json')
        : value
    );
    const cli = runCli(args);
    expect(cli.code).toBe(1);
    const verdict = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    expect(verdict.verdict).toBe('FAIL');
    expect(verdict.reasons.join(' ')).toContain('artifact expired');
  });

  it('wires cd-stage9-acceptance-verification into deploy.yml and stage9-testing aggregator', () => {
    const job = deployWorkflow.jobs['cd-stage9-acceptance-verification'];
    expect(job).toBeTruthy();
    expect(String(job.if)).toContain('always()');
    expect(job.needs).toContain('governance-acceptance-record');
    expect(job.needs).toContain('deploy-staging');
    expect(job.permissions).toMatchObject({
      contents: 'read',
      actions: 'read',
    });
    const text = JSON.stringify(job);
    expect(text).toContain('acceptance-record-${{ github.run_id }}');
    expect(text).toContain('evidence-release-readiness-${{ github.run_id }}');
    expect(text).toContain('scripts/ci/stage9-acceptance-verification.mjs');
    expect(text).toContain('--candidate-commit');
    expect(text).toContain('--candidate-digest');
    expect(text).toContain('STAGE9_RECORD_MAX_AGE_DAYS');
    expect(text).toContain('--max-age-days');
    expect(text).toContain('evidence-stage9-acceptance-verification-');
    const upload = job.steps.find((step) =>
      String(step.with?.name ?? '').includes(
        'evidence-stage9-acceptance-verification-'
      )
    );
    expect(upload?.if).toBe('always()');
    expect(upload?.with?.['retention-days']).toBe(90);

    const aggregator = deployWorkflow.jobs['stage9-testing'];
    expect(aggregator).toBeTruthy();
    expect(aggregator.needs).toEqual(['cd-stage9-acceptance-verification']);
    expect(String(aggregator.if)).toContain('always()');
    expect(aggregator['timeout-minutes']).toBeLessThanOrEqual(5);
    expect(JSON.stringify(aggregator)).toContain(
      'stage-aggregator-verdict.mjs stage9-testing'
    );

    // Ningún skip está autorizado en Stage 9 (gate final antes de producción).
    const skipped = evaluateStageAggregator({
      mode: 'stage9-testing',
      needs: { 'cd-stage9-acceptance-verification': { result: 'skipped' } },
    });
    expect(skipped).toEqual(['cd-stage9-acceptance-verification: skipped']);
    expect(
      evaluateStageAggregator({
        mode: 'stage9-testing',
        needs: { 'cd-stage9-acceptance-verification': { result: 'success' } },
      })
    ).toEqual([]);
  });
});
