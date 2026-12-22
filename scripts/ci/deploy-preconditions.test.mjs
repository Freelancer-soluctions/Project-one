import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  EXPECTED_AUD,
  EXPECTED_ISSUER,
  REPORT_KIND,
  evaluateAttestations,
  evaluateConcurrency,
  evaluateCredsSeparation,
  evaluateDigestEquality,
  evaluateGate,
  evaluateOidcProbe,
  evaluateRecordVigente,
  loadDeployProduction,
} from './deploy-preconditions.mjs';

const CLI = fileURLToPath(
  new URL('./deploy-preconditions.mjs', import.meta.url)
);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const deploySource = fs.readFileSync(
  path.join(ROOT, '.github/workflows/deploy.yml'),
  'utf8'
);
const deploy = parse(deploySource);
const NOW = new Date('2026-12-19T12:00:00Z');
const DIGEST = `sha256:${'a'.repeat(64)}`;
const OTHER_DIGEST = `sha256:${'b'.repeat(64)}`;
const COMMIT = 'abc123def456';
const WORKFLOW = 'owner/repo/.github/workflows/build.yml';

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempDir(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-preconditions-'));
  createdDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(
      path.join(dir, name),
      typeof content === 'string' ? content : JSON.stringify(content, null, 2)
    );
  }
  return dir;
}

function validRecord(overrides = {}) {
  return {
    version: 1,
    kind: 'stage9-acceptance-verification',
    generatedAt: '2026-12-19T10:00:00.000Z',
    verdict: 'PASS',
    status: 'PASS',
    reference: {
      commit: COMMIT,
      digest: DIGEST,
      generatedAt: '2026-12-19T10:00:00.000Z',
      ...(overrides.reference ?? {}),
    },
    ...overrides,
  };
}

function validAttestations(overrides = {}) {
  return {
    digest: DIGEST,
    verifications: [
      {
        predicateType: null,
        conclusion: 'success',
        status: 'completed',
        issuer: EXPECTED_ISSUER,
        signerWorkflow: WORKFLOW,
      },
      {
        predicateType: 'https://spdx.dev/Document/v2.3',
        conclusion: 'success',
        status: 'completed',
        issuer: EXPECTED_ISSUER,
        signerWorkflow: WORKFLOW,
      },
      {
        predicateType: 'https://cyclonedx.org/bom/v1',
        conclusion: 'success',
        status: 'completed',
        issuer: EXPECTED_ISSUER,
        signerWorkflow: WORKFLOW,
      },
    ],
    ...overrides,
  };
}

function validOidc(overrides = {}) {
  return {
    sub: 'repo:owner/repo:environment:production',
    aud: EXPECTED_AUD,
    probeVerified: true,
    repoCreatedAfterCutoff: false,
    ...overrides,
  };
}

function validCreds(overrides = {}) {
  return {
    planRoleArn: 'arn:aws:iam::123:role/prod-plan-readonly',
    applyRoleArn: 'arn:aws:iam::123:role/prod-apply',
    stage9Passed: true,
    ...overrides,
  };
}

function validConcurrency() {
  return {
    concurrency: {
      group: 'deploy-production',
      'cancel-in-progress': false,
      queue: 'single',
    },
  };
}

function validInputs(overrides = {}) {
  return {
    record: validRecord(),
    attestations: validAttestations(),
    candidateCommit: COMMIT,
    candidateDigest: DIGEST,
    stagingDigest: DIGEST,
    maxAgeDays: 30,
    now: NOW,
    expectedIssuer: EXPECTED_ISSUER,
    expectedWorkflow: WORKFLOW,
    oidc: validOidc(),
    creds: validCreds(),
    concurrency: validConcurrency(),
    ...overrides,
  };
}

function runCli(args, env = {}) {
  try {
    const stdout = execFileSync(process.execPath, [CLI, ...args], {
      cwd: ROOT,
      stdio: 'pipe',
      env: {
        ...process.env,
        STAGE10_CANDIDATE_COMMIT: '',
        STAGE10_CANDIDATE_DIGEST: '',
        STAGE10_STAGING_DIGEST: '',
        STAGE10_PLAN_ROLE_ARN: '',
        STAGE10_APPLY_ROLE_ARN: '',
        STAGE10_OIDC_SUB: '',
        STAGE10_OIDC_AUD: '',
        STAGE10_OIDC_PROBE_VERIFIED: '',
        STAGE10_REPO_CREATED_AFTER_CUTOFF: '',
        GITHUB_SHA: '',
        ...env,
      },
    });
    return { code: 0, output: stdout.toString() };
  } catch (error) {
    return {
      code: error.status,
      output: `${error.stdout?.toString() ?? ''}${error.stderr?.toString() ?? ''}`,
    };
  }
}

const CLI_OK_ARGS = [
  '--candidate-commit',
  COMMIT,
  '--candidate-digest',
  DIGEST,
  '--staging-digest',
  DIGEST,
  '--plan-role-arn',
  'arn:aws:iam::123:role/prod-plan-readonly',
  '--apply-role-arn',
  'arn:aws:iam::123:role/prod-apply',
  '--oidc-sub',
  'repo:owner/repo:environment:production',
  '--oidc-aud',
  EXPECTED_AUD,
  '--oidc-probe-verified',
  'true',
  '--expected-workflow',
  WORKFLOW,
  '--now',
  '2026-12-19T12:00:00Z',
];

describe('digest equality (task 1.1, D1)', () => {
  it('passes when candidate, record and staging digests are equal', () => {
    const result = evaluateDigestEquality({
      candidateDigest: DIGEST,
      stagingDigest: DIGEST,
      record: validRecord(),
    });
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('fails closed when the record or staging digest differs', () => {
    const mismatch = evaluateDigestEquality({
      candidateDigest: OTHER_DIGEST,
      stagingDigest: DIGEST,
      record: validRecord(),
    });
    expect(mismatch.ok).toBe(false);
    expect(mismatch.errors.join(' ')).toContain('record Stage 9');
    const staging = evaluateDigestEquality({
      candidateDigest: DIGEST,
      stagingDigest: OTHER_DIGEST,
      record: validRecord(),
    });
    expect(staging.ok).toBe(false);
    expect(staging.errors.join(' ')).toContain('staging');
  });

  it('fails closed when a digest is missing', () => {
    const result = evaluateDigestEquality({
      candidateDigest: '',
      stagingDigest: '',
      record: { reference: {} },
    });
    expect(result.ok).toBe(false);
    expect(result.errors.length).toBeGreaterThanOrEqual(3);
  });
});

describe('attestation verify (task 1.1, D2)', () => {
  it('passes with all three attestations green and matching identity', () => {
    const result = evaluateAttestations({
      payload: validAttestations(),
      candidateDigest: DIGEST,
      expectedIssuer: EXPECTED_ISSUER,
      expectedWorkflow: WORKFLOW,
    });
    expect(result.ok).toBe(true);
    expect(result.verifications).toBe(3);
  });

  it('fails closed when an attestation verification fails', () => {
    const payload = validAttestations();
    payload.verifications[0].conclusion = 'failure';
    const result = evaluateAttestations({
      payload,
      candidateDigest: DIGEST,
      expectedIssuer: EXPECTED_ISSUER,
      expectedWorkflow: WORKFLOW,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('provenance');
  });

  it('fails closed when an attestation is missing', () => {
    const payload = validAttestations();
    payload.verifications = payload.verifications.slice(0, 1);
    const result = evaluateAttestations({
      payload,
      candidateDigest: DIGEST,
      expectedWorkflow: WORKFLOW,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('sbom');
  });

  it('fails closed on issuer or signer workflow mismatch', () => {
    const badIssuer = validAttestations();
    badIssuer.verifications[0].issuer = 'https://evil.example';
    expect(
      evaluateAttestations({
        payload: badIssuer,
        candidateDigest: DIGEST,
        expectedWorkflow: WORKFLOW,
      }).errors.join(' ')
    ).toContain('issuer distinto');
    const badWorkflow = validAttestations();
    badWorkflow.verifications[1].signerWorkflow =
      'owner/repo/.github/workflows/other.yml';
    expect(
      evaluateAttestations({
        payload: badWorkflow,
        candidateDigest: DIGEST,
        expectedWorkflow: WORKFLOW,
      }).errors.join(' ')
    ).toContain('signer workflow distinto');
  });

  it('fails closed on payload digest mismatch or missing payload', () => {
    const payload = validAttestations({ digest: OTHER_DIGEST });
    expect(evaluateAttestations({ payload, candidateDigest: DIGEST }).ok).toBe(
      false
    );
    expect(evaluateAttestations({ payload: null }).ok).toBe(false);
  });
});

describe('record vigente (task 1.1, D3)', () => {
  it('passes when the Stage 9 PASS record is current and matches', () => {
    const result = evaluateRecordVigente({
      record: validRecord(),
      candidateCommit: COMMIT,
      candidateDigest: DIGEST,
      maxAgeDays: 30,
      now: NOW,
    });
    expect(result.ok).toBe(true);
    expect(result.ageDays).toBeLessThan(1);
  });

  it('fails closed when the record is expired', () => {
    const old = validRecord({
      reference: {
        commit: COMMIT,
        digest: DIGEST,
        generatedAt: '2026-09-01T00:00:00.000Z',
      },
    });
    const result = evaluateRecordVigente({
      record: old,
      candidateCommit: COMMIT,
      candidateDigest: DIGEST,
      maxAgeDays: 30,
      now: NOW,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('record vencido');
  });

  it('fails closed when the record is for another commit or digest', () => {
    const otherCommit = evaluateRecordVigente({
      record: validRecord(),
      candidateCommit: 'other-commit',
      candidateDigest: DIGEST,
      now: NOW,
    });
    expect(otherCommit.ok).toBe(false);
    expect(otherCommit.errors.join(' ')).toContain('otro commit');
    const otherDigest = evaluateRecordVigente({
      record: validRecord(),
      candidateCommit: COMMIT,
      candidateDigest: OTHER_DIGEST,
      now: NOW,
    });
    expect(otherDigest.ok).toBe(false);
    expect(otherDigest.errors.join(' ')).toContain('otro digest');
  });

  it('fails closed when the record is not PASS or missing', () => {
    const failed = evaluateRecordVigente({
      record: { ...validRecord(), verdict: 'FAIL' },
      candidateCommit: COMMIT,
      candidateDigest: DIGEST,
      now: NOW,
    });
    expect(failed.ok).toBe(false);
    expect(failed.errors.join(' ')).toContain('no es PASS');
    expect(
      evaluateRecordVigente({ record: null, candidateCommit: COMMIT, now: NOW })
        .ok
    ).toBe(false);
    const badKind = evaluateRecordVigente({
      record: { ...validRecord(), kind: 'other' },
      candidateCommit: COMMIT,
      candidateDigest: DIGEST,
      now: NOW,
    });
    expect(badKind.ok).toBe(false);
  });
});

describe('OIDC probe (task 1.1, D4)', () => {
  it('passes with a verified probe, production sub and sts.amazonaws.com aud', () => {
    expect(evaluateOidcProbe(validOidc()).ok).toBe(true);
    expect(
      evaluateOidcProbe(
        validOidc({
          sub: 'repo:owner@123/repo@456:environment:production',
          repoCreatedAfterCutoff: true,
        })
      ).ok
    ).toBe(true);
  });

  it('fails closed when the probe was not run (role apply not assumed)', () => {
    const result = evaluateOidcProbe(validOidc({ probeVerified: false }));
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('probe');
  });

  it('fails closed on wrong aud, invalid sub or missing immutable IDs', () => {
    expect(
      evaluateOidcProbe(validOidc({ aud: 'github.com' })).errors.join(' ')
    ).toContain('aud OIDC invalido');
    expect(
      evaluateOidcProbe(validOidc({ sub: 'repo:other' })).errors.join(' ')
    ).toContain('sub OIDC invalido');
    const legacyAfterCutoff = evaluateOidcProbe(
      validOidc({ repoCreatedAfterCutoff: true })
    );
    expect(legacyAfterCutoff.ok).toBe(false);
    expect(legacyAfterCutoff.errors.join(' ')).toContain('IDs inmutables');
  });
});

describe('credenciales plan/apply y concurrencia (tasks 1.1, 2.1, D5, D6)', () => {
  it('passes with distinct plan and apply roles after Stage 9', () => {
    expect(evaluateCredsSeparation(validCreds()).ok).toBe(true);
  });

  it('fails closed when a single role is used for plan and apply', () => {
    const result = evaluateCredsSeparation(
      validCreds({ applyRoleArn: 'arn:aws:iam::123:role/prod-plan-readonly' })
    );
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('roles distintos');
  });

  it('fails closed when a role is missing or Stage 9 did not pass', () => {
    expect(evaluateCredsSeparation(validCreds({ planRoleArn: '' })).ok).toBe(
      false
    );
    expect(
      evaluateCredsSeparation(validCreds({ stage9Passed: false })).ok
    ).toBe(false);
  });

  it('queues a second deploy without cancelling the active one', () => {
    const single = evaluateConcurrency({
      deployProduction: validConcurrency(),
    });
    expect(single.ok).toBe(true);
    expect(single.queue).toBe('single');
    expect(single.queued).toBe(true);
    const max = evaluateConcurrency({
      deployProduction: {
        concurrency: {
          group: 'deploy-production',
          'cancel-in-progress': false,
          queue: 'max',
        },
      },
    });
    expect(max.ok).toBe(true);
    const cancelled = evaluateConcurrency({
      deployProduction: {
        concurrency: {
          group: 'deploy-production',
          'cancel-in-progress': true,
          queue: 'single',
        },
      },
    });
    expect(cancelled.ok).toBe(false);
    expect(cancelled.errors.join(' ')).toContain('cancel-in-progress');
  });

  it('fails closed on a wrong concurrency group or missing concurrency', () => {
    expect(
      evaluateConcurrency({
        deployProduction: {
          concurrency: {
            group: 'other',
            'cancel-in-progress': false,
            queue: 'single',
          },
        },
      }).ok
    ).toBe(false);
    expect(evaluateConcurrency({ deployProduction: {} }).ok).toBe(false);
  });

  it('the real deploy-production job uses deploy-production with cancel-in-progress: false', () => {
    const loaded = loadDeployProduction(
      path.join(ROOT, '.github/workflows/deploy.yml')
    );
    expect(loaded.error).toBeNull();
    const result = evaluateConcurrency({ deployProduction: loaded.job });
    expect(result.ok).toBe(true);
    expect(result.cancelInProgress).toBe(false);
  });
});

describe('gate + CLI + wiring', () => {
  it('smoke: passes with a valid Stage 9 record and all preconditions', () => {
    const report = evaluateGate(validInputs());
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.errors).toEqual([]);
    expect(report.checks.digest.ok).toBe(true);
    expect(report.checks.record.ok).toBe(true);
    expect(report.checks.attestation.ok).toBe(true);
    expect(report.checks.oidc.ok).toBe(true);
    expect(report.checks.creds.ok).toBe(true);
    expect(report.checks.concurrency.queued).toBe(true);
  });

  it('derives candidate and staging digest from the record when omitted', () => {
    const report = evaluateGate(
      validInputs({ candidateDigest: '', stagingDigest: '' })
    );
    expect(report.verdict).toBe('PASS');
    expect(report.checks.digest.candidateDigest).toBe(DIGEST);
  });

  it('fails closed on digest difference, attestation failure or expired record', () => {
    expect(
      evaluateGate(validInputs({ candidateDigest: OTHER_DIGEST })).verdict
    ).toBe('FAIL');
    const badAttest = validAttestations();
    badAttest.verifications[2].conclusion = 'failure';
    expect(evaluateGate(validInputs({ attestations: badAttest })).verdict).toBe(
      'FAIL'
    );
    const old = validRecord({
      reference: {
        commit: COMMIT,
        digest: DIGEST,
        generatedAt: '2026-01-01T00:00:00.000Z',
      },
    });
    expect(evaluateGate(validInputs({ record: old })).verdict).toBe('FAIL');
  });

  it('CLI smoke: exit 0 with a valid record and writes the report', () => {
    const dir = tempDir({
      'record.json': validRecord(),
      'attestations.json': validAttestations(),
    });
    const out = path.join(dir, 'report.json');
    const result = runCli([
      '--record',
      path.join(dir, 'record.json'),
      '--attestation-results',
      path.join(dir, 'attestations.json'),
      ...CLI_OK_ARGS,
      '--out',
      out,
    ]);
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.verdict).toBe('PASS');
  });

  it('CLI fails (exit 1) on digest difference, attestation fail or expired record', () => {
    const dir = tempDir({
      'record.json': validRecord(),
      'attestations.json': validAttestations(),
    });
    const out = path.join(dir, 'report.json');
    const digestDiff = runCli([
      '--record',
      path.join(dir, 'record.json'),
      '--attestation-results',
      path.join(dir, 'attestations.json'),
      ...CLI_OK_ARGS.map((item) => (item === DIGEST ? OTHER_DIGEST : item)),
      '--out',
      out,
    ]);
    expect(digestDiff.code).toBe(1);
    const badAttest = validAttestations();
    badAttest.verifications[0].conclusion = 'failure';
    const badDir = tempDir({
      'record.json': validRecord(),
      'attestations.json': badAttest,
    });
    const attestationFail = runCli([
      '--record',
      path.join(badDir, 'record.json'),
      '--attestation-results',
      path.join(badDir, 'attestations.json'),
      ...CLI_OK_ARGS,
      '--out',
      path.join(badDir, 'report.json'),
    ]);
    expect(attestationFail.code).toBe(1);
    const oldDir = tempDir({
      'record.json': validRecord({
        reference: {
          commit: COMMIT,
          digest: DIGEST,
          generatedAt: '2026-01-01T00:00:00.000Z',
        },
      }),
      'attestations.json': validAttestations(),
    });
    const expired = runCli([
      '--record',
      path.join(oldDir, 'record.json'),
      '--attestation-results',
      path.join(oldDir, 'attestations.json'),
      ...CLI_OK_ARGS,
      '--out',
      path.join(oldDir, 'report.json'),
    ]);
    expect(expired.code).toBe(1);
  });

  it('wires the Stage 10 job in deploy.yml with needs and if: success() (no always)', () => {
    const job = deploy.jobs['cd-stage10-deploy-preconditions'];
    expect(job).toBeTruthy();
    expect(job.needs).toEqual(['cd-stage9-acceptance-verification']);
    expect(job.if).toBe('success()');
    expect(String(job.if)).not.toContain('always()');
    expect(job['timeout-minutes']).toBeLessThanOrEqual(10);
    const download = job.steps.find(
      (step) =>
        String(step.uses ?? '').startsWith('actions/download-artifact@') &&
        step.with?.name ===
          'evidence-stage9-acceptance-verification-${{ github.run_id }}'
    );
    expect(download).toBeTruthy();
    const scriptStep = job.steps.find(
      (step) =>
        typeof step.run === 'string' &&
        step.run.includes('scripts/ci/deploy-preconditions.mjs')
    );
    expect(scriptStep).toBeTruthy();
    expect(scriptStep.run).toContain('acceptance-verification.json');
    const upload = job.steps.find((step) =>
      String(step.uses ?? '').startsWith('actions/upload-artifact@')
    );
    expect(upload?.with?.name).toBe(
      'evidence-stage10-deploy-preconditions-${{ github.run_id }}'
    );
    expect(String(deploySource)).toContain(
      'STAGE 10: PLACEHOLDERS DE MEMBER JOBS'
    );
    expect(deploy.jobs['cd-stage10-deploy-preconditions'].name).not.toContain(
      'placeholder'
    );
  });
});
