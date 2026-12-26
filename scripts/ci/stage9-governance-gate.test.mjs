import crypto from 'node:crypto';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import {
  APPROVAL_MAX_AGE_DAYS,
  BUNDLE_KIND,
  GOVERNANCE_KIND,
  classifyMigration,
  classifyRisk,
  evaluateCodeFreeze,
  evaluateIntegrity,
  evaluatePhaseA,
  evaluatePhaseB,
  evaluatePhaseC,
  evaluatePolicyAsCode,
  evaluateQualityRecord,
  evaluateReleaseNotes,
  evaluateRollbackGate,
  evaluateSecurityReadiness,
  evaluateSod,
} from './stage9-governance-gate.mjs';
import { evaluateWafIngressManifests } from './policy-waf-ingress.mjs';

const CLI = fileURLToPath(
  new URL('./stage9-governance-gate.mjs', import.meta.url)
);
const ROOT = path.resolve(path.dirname(CLI), '../..');
const COMMIT = 'c0ffee1234567890';
const DIGEST = `sha256:${'a'.repeat(64)}`;
const IMAGE = `123456789012.dkr.ecr.us-east-1.amazonaws.com/project-one-server@${DIGEST}`;
const NOW = '2026-12-18T12:00:00.000Z';
const TODAY = '2026-12-18';

const sha = (content) =>
  crypto.createHash('sha256').update(content).digest('hex');

function write(inputDir, name, content) {
  const target = path.join(inputDir, name);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(
    target,
    typeof content === 'string' ? content : JSON.stringify(content, null, 2)
  );
  return content;
}

function buildFixture(overrides = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stage9-gov-'));
  const inputDir = path.join(dir, 'inputs');
  fs.mkdirSync(inputDir, { recursive: true });

  const readiness = write(inputDir, 'readiness.json', {
    kind: 'stage7-release-readiness-report',
    verdict: 'PASS',
    categories: {
      security: {
        result: 'PASS',
        gates: [{ name: 'DAST', result: 'PASS' }],
        dast: { newHigh: 0, newCritical: 0 },
      },
    },
  });
  const acceptance = write(inputDir, 'acceptance-record.json', {
    kind: 'acceptance-record',
  });
  const perfVerdict = write(inputDir, 'perf-verdict.json', {
    kind: 'stage8-perf-verdict',
    verdict: 'PASS',
  });
  const wafDir = path.join(dir, 'deploy');
  fs.mkdirSync(path.join(wafDir, 'k8s'), { recursive: true });
  fs.writeFileSync(
    path.join(wafDir, 'k8s', 'ingress.yaml'),
    `apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: api
  namespace: default
  annotations:
    alb.ingress.kubernetes.io/wafv2-acl-arn: arn:aws:wafv2:us-east-1:123456789012:regional/webacl/example/abc
spec:
  ingressClassName: alb
`
  );

  const manifest = {
    kind: 'stage7-evidence-manifest',
    commitSha: COMMIT,
    imageDigest: DIGEST,
    files: [
      {
        path: 'readiness.json',
        sha256: sha(JSON.stringify(readiness, null, 2)),
      },
      {
        path: 'acceptance-record.json',
        sha256: sha(JSON.stringify(acceptance, null, 2)),
      },
    ],
  };
  const runRecord = {
    kind: 'perf-run-record',
    commit: COMMIT,
    digest: DIGEST,
    files: {
      'perf-verdict.json': sha(JSON.stringify(perfVerdict, null, 2)),
    },
  };
  const qualityRecord = {
    analysisId: 'AX-123',
    alert_status: 'OK',
    commit: COMMIT,
  };
  const waiverRegister = { kind: 'stage7-waiver-register', entries: [] };
  const plan = {
    format_version: '1.2',
    resource_changes: [
      { address: 'aws_ecs_service.api', change: { actions: ['update'] } },
    ],
    configuration: {
      root_module: {
        resources: [
          {
            address: 'aws_lb.api',
            expressions: {
              waf: {
                references: [['aws_wafv2_web_acl', 'main', 'arn']],
              },
            },
          },
        ],
      },
    },
  };
  const taskDefinition = {
    containerDefinitions: [{ name: 'api', image: IMAGE }],
  };
  const deploymentRecord = {
    imageDigest: `sha256:${'c'.repeat(64)}`,
    previousImageDigest: `sha256:${'b'.repeat(64)}`,
    previousRetained: true,
    previousAttestationVerified: true,
  };
  const migrations = [{ name: '20260101_expand_users', phase: 'expand' }];
  const releaseNotes = '# Release 1.4.0\n\nCambios de ejemplo.\n';
  const changelog = '# Changelog\n\n## 1.4.0\n- Cambio de ejemplo\n';

  const base = {
    candidateCommit: COMMIT,
    candidateDigest: DIGEST,
    manifest,
    inputDirs: [inputDir],
    runRecords: [runRecord],
    qualityRecord,
    readiness,
    waiverRegister,
    today: TODAY,
    version: '1.4.0',
    releaseNotes,
    changelog,
    plan,
    taskDefinition,
    wafManifestInputs: [wafDir],
    deploymentRecord,
    migrations,
    codeFreeze: null,
    now: NOW,
    changedPaths: ['apps/server/src/orders/service.ts'],
    labels: [],
    author: 'alice',
    approver: 'bob',
    ...overrides,
  };
  return { dir, inputDir, wafDir, base };
}

const passingApproval = {
  approver: 'bob',
  actor: 'ci-bot',
  author: 'alice',
  approved: true,
  status: 'approved',
  commit: COMMIT,
  digest: DIGEST,
  changeRecord: 'CR-2026-001',
  approvedAt: '2026-12-16T10:00:00.000Z',
  srbApproved: false,
};

function runCliResult(args) {
  try {
    return {
      status: 0,
      stdout: execFileSync(process.execPath, [CLI, ...args], {
        stdio: 'pipe',
        encoding: 'utf8',
      }),
      stderr: '',
    };
  } catch (error) {
    return {
      status: error.status,
      stdout: error.stdout ?? '',
      stderr: error.stderr ?? '',
    };
  }
}

describe('governance gate A (automated, fail-closed)', () => {
  it('passes with a complete valid fixture and requests human approval B', () => {
    const { base } = buildFixture();
    const result = evaluatePhaseA(base);
    expect(result.kind).toBe(GOVERNANCE_KIND);
    expect(result.verdict).toBe('PASS');
    expect(result.errors).toEqual([]);
    expect(result.stageB.requested).toBe(true);
    expect(result.risk.risk).toBe('standard');
    for (const section of Object.values(result.sections)) {
      expect(section.status).toBe('PASS');
    }
  });

  it('does not request B when A fails', () => {
    const { base } = buildFixture({ qualityRecord: null });
    const result = evaluatePhaseA(base);
    expect(result.verdict).toBe('FAIL');
    expect(result.stageB.requested).toBe(false);
  });

  it('fails on manifest integrity mismatch and missing file', () => {
    const { base, inputDir } = buildFixture();
    write(inputDir, 'readiness.json', { tampered: true });
    const result = evaluatePhaseA(base);
    expect(result.sections.integrity.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('SHA-256 distinto');

    const missing = evaluateIntegrity({
      manifest: {
        files: [{ path: 'nope.json', sha256: 'a'.repeat(64) }],
      },
      inputDirs: [inputDir],
    });
    expect(missing.status).toBe('FAIL');
    expect(missing.errors.join(' ')).toContain('ausente');
  });

  it('fails on link mismatch (manifest commit/digest or run record)', () => {
    const { base } = buildFixture({
      candidateCommit: 'other-commit',
      candidateDigest: `sha256:${'f'.repeat(64)}`,
    });
    const result = evaluatePhaseA(base);
    expect(result.sections.link.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('candidato');
  });

  it('reads Stage 4 quality record; informative is not PASS', () => {
    const ok = evaluateQualityRecord({
      record: { analysisId: 'A1', alert_status: 'OK', commit: COMMIT },
      candidateCommit: COMMIT,
    });
    expect(ok.status).toBe('PASS');

    const informative = evaluateQualityRecord({
      record: {
        analysisId: 'A1',
        alert_status: 'OK',
        commit: COMMIT,
        informative: true,
      },
      candidateCommit: COMMIT,
    });
    expect(informative.status).toBe('INFORMATIVE');
    expect(informative.informative).toBe(true);
    expect(informative.errors.join(' ')).toContain('informativo');

    const mismatch = evaluateQualityRecord({
      record: { analysisId: 'A1', alert_status: 'ERROR', commit: COMMIT },
      candidateCommit: COMMIT,
    });
    expect(mismatch.status).toBe('FAIL');
  });

  it('security from readiness.json: High/Critical without waiver fails; Prowler advisory only informed', () => {
    const readiness = {
      categories: {
        security: {
          result: 'PASS',
          gates: [{ name: 'DAST', result: 'PASS' }],
          dast: { newHigh: 2, newCritical: 0 },
          advisories: [{ name: 'Prowler', note: 'advisory' }],
        },
      },
    };
    const noWaiver = evaluateSecurityReadiness({
      readiness,
      waiverEntries: [],
      today: TODAY,
    });
    expect(noWaiver.status).toBe('FAIL');
    expect(noWaiver.errors.join(' ')).toContain('sin waiver');
    expect(noWaiver.prowler).toBe('advisory');

    const waiver = evaluateSecurityReadiness({
      readiness,
      waiverEntries: [
        {
          id: 'dast-1',
          type: 'dast',
          deadline: '2026-12-31',
          owner: 'sec',
          reason: 'accepted',
        },
      ],
      today: TODAY,
    });
    expect(waiver.status).toBe('PASS');
    expect(waiver.dast.waived).toBe(true);

    const gateFail = evaluateSecurityReadiness({
      readiness: {
        categories: {
          security: {
            result: 'FAIL',
            gates: [{ name: 'DAST', result: 'FAIL' }],
          },
        },
      },
      today: TODAY,
    });
    expect(gateFail.status).toBe('FAIL');
  });

  it('release notes and CHANGELOG must match candidate version', () => {
    expect(
      evaluateReleaseNotes({
        version: '1.4.0',
        releaseNotes: 'Release 1.4.0 notes',
        changelog: '# Changelog\n\n## 1.4.0\n- x',
      }).status
    ).toBe('PASS');

    const wrong = evaluateReleaseNotes({
      version: '2.0.0',
      releaseNotes: 'Release 1.4.0 notes',
      changelog: '# Changelog\n\n## 1.4.0\n- x',
    });
    expect(wrong.status).toBe('FAIL');
    expect(wrong.errors.join(' ')).toContain('no mencionan');
    expect(wrong.errors.join(' ')).toContain('CHANGELOG sin entrada');
  });

  it('policy-as-code: plan delete, WAF references, task definition digest, WAF negative test', () => {
    const { base } = buildFixture();
    const good = evaluatePolicyAsCode({
      plan: base.plan,
      taskDefinition: base.taskDefinition,
      wafManifestInputs: base.wafManifestInputs,
    });
    expect(good.status).toBe('PASS');
    expect(good.checks.wafNegativeTest.status).toBe('PASS');

    const noWafRef = evaluatePolicyAsCode({
      plan: { resource_changes: [], configuration: {} },
      taskDefinition: base.taskDefinition,
    });
    expect(noWafRef.status).toBe('FAIL');
    expect(noWafRef.errors.join(' ')).toContain(
      'configuration.expressions.references'
    );

    const destructivePlan = evaluatePolicyAsCode({
      plan: {
        resource_changes: [
          {
            address: 'aws_rds_cluster.db',
            change: { actions: ['delete', 'create'] },
          },
        ],
        configuration: {
          x: { references: [['aws_wafv2_web_acl', 'main', 'arn']] },
        },
      },
      taskDefinition: base.taskDefinition,
    });
    expect(destructivePlan.status).toBe('FAIL');
    expect(destructivePlan.errors.join(' ')).toContain('destructiva');

    const tagImage = evaluatePolicyAsCode({
      plan: base.plan,
      taskDefinition: {
        containerDefinitions: [
          { name: 'api', image: 'repo/project-one-server:latest' },
        ],
      },
    });
    expect(tagImage.status).toBe('FAIL');
    expect(tagImage.errors.join(' ')).toContain('no fijada por digest');
  });

  it('fails when WAF manifests lack the annotation (negative scenario)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'waf-bad-'));
    fs.writeFileSync(
      path.join(dir, 'ingress.yaml'),
      'kind: Ingress\nmetadata:\n  name: public\nspec:\n  ingressClassName: alb\n'
    );
    const result = evaluateWafIngressManifests({ inputPaths: [dir] });
    expect(result.verdict).toBe('FAIL');
    const { base } = buildFixture({ wafManifestInputs: [dir] });
    const phase = evaluatePhaseA(base);
    expect(phase.sections.policy.status).toBe('FAIL');
    expect(phase.errors.join(' ')).toContain('wafv2-acl-arn');
  });

  it('rollback gate: current/previous digest + attestation + expand-only migrations', () => {
    const good = evaluateRollbackGate({
      deploymentRecord: {
        imageDigest: 'sha256:cur',
        previousImageDigest: 'sha256:prev',
        previousRetained: true,
        previousAttestationVerified: true,
      },
      migrations: [{ name: 'expand', phase: 'expand' }],
      waiverEntries: [],
      today: TODAY,
    });
    expect(good.status).toBe('PASS');

    const destructiveNoWaiver = evaluateRollbackGate({
      deploymentRecord: {
        imageDigest: 'sha256:cur',
        previousImageDigest: 'sha256:prev',
        previousRetained: true,
        previousAttestationVerified: true,
      },
      migrations: [
        { name: 'drop_users', phase: 'destructive', sql: 'DROP TABLE "User";' },
      ],
      waiverEntries: [],
      today: TODAY,
    });
    expect(destructiveNoWaiver.status).toBe('FAIL');
    expect(destructiveNoWaiver.errors.join(' ')).toContain('sin waiver activo');

    const destructiveWaived = evaluateRollbackGate({
      deploymentRecord: {
        imageDigest: 'sha256:cur',
        previousImageDigest: 'sha256:prev',
        previousRetained: true,
        previousAttestationVerified: true,
      },
      migrations: [{ name: 'drop_users', phase: 'destructive' }],
      waiverEntries: [
        {
          id: 'drop_users',
          deadline: '2026-12-31',
          owner: 'db',
          reason: 'approved',
        },
      ],
      today: TODAY,
    });
    expect(destructiveWaived.status).toBe('PASS');

    const contract = evaluateRollbackGate({
      deploymentRecord: {
        imageDigest: 'sha256:cur',
        previousImageDigest: 'sha256:prev',
        previousRetained: true,
        previousAttestationVerified: true,
      },
      migrations: [{ name: 'drop_old_col', phase: 'contract' }],
      waiverEntries: [],
      today: TODAY,
    });
    expect(contract.status).toBe('FAIL');
    expect(contract.errors.join(' ')).toContain('release aparte');

    const notRetained = evaluateRollbackGate({
      deploymentRecord: {
        imageDigest: 'sha256:cur',
        previousImageDigest: 'sha256:prev',
        previousRetained: false,
        previousAttestationVerified: true,
      },
      migrations: [],
      waiverEntries: [],
      today: TODAY,
    });
    expect(notRetained.status).toBe('FAIL');
    expect(notRetained.errors.join(' ')).toContain('no retenido');

    expect(
      classifyMigration({ name: 'x', sql: 'TRUNCATE TABLE t' }).phase
    ).toBe('destructive');
  });

  it('code freeze check: active window requires bounded approved exception', () => {
    const config = {
      windows: [{ start: '2026-12-17T00:00:00Z', end: '2026-12-20T00:00:00Z' }],
      exceptions: [],
    };
    const blocked = evaluateCodeFreeze({ config, now: NOW });
    expect(blocked.status).toBe('FAIL');
    expect(blocked.active).toBe(true);
    expect(blocked.errors.join(' ')).toContain('freeze activo');

    const allowed = evaluateCodeFreeze({
      config: {
        windows: config.windows,
        exceptions: [
          {
            start: '2026-12-18T00:00:00Z',
            end: '2026-12-19T00:00:00Z',
            approvedBy: 'cto',
            reason: 'hotfix',
          },
        ],
      },
      now: NOW,
    });
    expect(allowed.status).toBe('PASS');
    expect(allowed.exception.approvedBy).toBe('cto');

    const outside = evaluateCodeFreeze({
      config,
      now: '2026-01-01T00:00:00Z',
    });
    expect(outside.status).toBe('PASS');
    expect(outside.active).toBe(false);
  });

  it('waiver expiry and SoD exception registration', () => {
    const { base } = buildFixture({
      waiverRegister: {
        entries: [
          {
            id: 'w-old',
            owner: 'team',
            deadline: '2026-01-01',
            reason: 'expired',
            created: '2025-12-01',
          },
        ],
      },
    });
    const expired = evaluatePhaseA(base);
    expect(expired.sections.waivers.status).toBe('FAIL');
    expect(expired.errors.join(' ')).toContain('w-old');

    const selfReview = evaluateSod({
      waiverEntries: [],
      approver: 'alice',
      author: 'alice',
      today: TODAY,
    });
    expect(selfReview.status).toBe('FAIL');

    const withException = evaluateSod({
      waiverEntries: [
        {
          id: 'sod-1',
          type: 'sod-exception',
          owner: 'cto',
          deadline: '2026-12-31',
          reason: 'only approver available',
        },
      ],
      approver: 'alice',
      author: 'alice',
      today: TODAY,
    });
    expect(withException.status).toBe('PASS');
    expect(withException.sodException.id).toBe('sod-1');
  });

  it('marks emergency route with reduced checklist and post-review', () => {
    const { base } = buildFixture({ emergency: true });
    const result = evaluatePhaseA(base);
    expect(result.verdict).toBe('PASS');
    expect(result.stageB.checklist).toBe('reduced');
    expect(result.stageB.postReviewRequired).toBe(true);
  });

  it('classifies risk from paths/labels and destructive migration/ingress', () => {
    expect(
      classifyRisk({ changedPaths: ['apps/server/src/auth/login.ts'] }).risk
    ).toBe('high');
    expect(
      classifyRisk({ changedPaths: ['infrastructure/main.tf'] }).risk
    ).toBe('high');
    expect(classifyRisk({ labels: ['risk:high'] }).risk).toBe('high');
    expect(
      classifyRisk({ changedPaths: ['apps/client/src/orders/page.tsx'] }).risk
    ).toBe('standard');
    expect(classifyRisk({ destructiveMigrations: true }).risk).toBe('high');
  });
});

describe('governance gate B (human approval, only if A passed)', () => {
  const passingA = () => {
    const { base } = buildFixture();
    return evaluatePhaseA(base);
  };

  it('is not requested when A failed', () => {
    const { base } = buildFixture({ qualityRecord: null });
    const phaseA = evaluatePhaseA(base);
    const result = evaluatePhaseB({
      phaseA,
      approval: passingApproval,
      now: NOW,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.approvalRequested).toBe(false);
  });

  it('is requested and fails closed when approval record is missing', () => {
    const result = evaluatePhaseB({
      phaseA: passingA(),
      approval: null,
      now: NOW,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.approvalRequested).toBe(true);
    expect(result.errors.join(' ')).toContain('solicitada');
  });

  it('passes with valid approval (digest+commit pinned, change request, ≤7 days)', () => {
    const result = evaluatePhaseB({
      phaseA: passingA(),
      approval: passingApproval,
      now: NOW,
    });
    expect(result.verdict).toBe('PASS');
    expect(result.approvalRequested).toBe(true);
    expect(result.changeRecord).toBe('CR-2026-001');
    expect(APPROVAL_MAX_AGE_DAYS).toBe(7);
  });

  it('rejects self-review unless a registered SoD exception exists', () => {
    const selfReview = evaluatePhaseB({
      phaseA: passingA(),
      approval: { ...passingApproval, author: 'bob' },
      now: NOW,
    });
    expect(selfReview.verdict).toBe('FAIL');
    expect(selfReview.errors.join(' ')).toContain('self-review');

    const withSod = evaluatePhaseB({
      phaseA: passingA(),
      approval: {
        ...passingApproval,
        author: 'bob',
        sodException: {
          owner: 'cto',
          deadline: '2026-12-31',
          reason: 'sole approver',
        },
      },
      now: NOW,
    });
    expect(withSod.verdict).toBe('PASS');
  });

  it('rejects approver equal to triggerer, expired approval (>7 days) and unpinned digest/commit', () => {
    const triggerer = evaluatePhaseB({
      phaseA: passingA(),
      approval: { ...passingApproval, actor: 'bob' },
      now: NOW,
    });
    expect(triggerer.verdict).toBe('FAIL');
    expect(triggerer.errors.join(' ')).toContain('triggerer');

    const expired = evaluatePhaseB({
      phaseA: passingA(),
      approval: { ...passingApproval, approvedAt: '2026-12-01T00:00:00.000Z' },
      now: NOW,
    });
    expect(expired.verdict).toBe('FAIL');
    expect(expired.errors.join(' ')).toContain('vencida');

    const unpinned = evaluatePhaseB({
      phaseA: passingA(),
      approval: { ...passingApproval, digest: 'sha256:other' },
      now: NOW,
    });
    expect(unpinned.verdict).toBe('FAIL');
    expect(unpinned.errors.join(' ')).toContain('digest');

    const noChange = evaluatePhaseB({
      phaseA: passingA(),
      approval: { ...passingApproval, changeRecord: '' },
      now: NOW,
    });
    expect(noChange.verdict).toBe('FAIL');
    expect(noChange.errors.join(' ')).toContain('change request');
  });

  it('requires SRB approval only for high risk', () => {
    const { base } = buildFixture({
      changedPaths: ['apps/server/src/auth/login.ts'],
    });
    const phaseA = evaluatePhaseA(base);
    expect(phaseA.risk.risk).toBe('high');
    expect(phaseA.stageB.srbRequired).toBe(true);

    const noSrb = evaluatePhaseB({
      phaseA,
      approval: passingApproval,
      now: NOW,
    });
    expect(noSrb.verdict).toBe('FAIL');
    expect(noSrb.errors.join(' ')).toContain('SRB');

    const withSrb = evaluatePhaseB({
      phaseA,
      approval: { ...passingApproval, srbApproved: true },
      now: NOW,
    });
    expect(withSrb.verdict).toBe('PASS');
  });
});

describe('governance gate C (sealing) and CLI', () => {
  const passingA = () => {
    const { base } = buildFixture();
    return evaluatePhaseA(base);
  };

  it('seals the bundle on a draft release (draftRelease=true)', () => {
    const { dir, base } = buildFixture();
    const phaseA = evaluatePhaseA(base);
    const phaseB = evaluatePhaseB({
      phaseA,
      approval: passingApproval,
      now: NOW,
    });
    const file = path.join(dir, 'note.txt');
    fs.writeFileSync(file, 'evidence');
    const result = evaluatePhaseC({
      phaseA,
      phaseB,
      draftRelease: true,
      releaseRef: 'v1.4.0-draft',
      files: [file],
      version: '1.4.0',
      now: NOW,
    });
    expect(result.verdict).toBe('PASS');
    expect(result.bundle.kind).toBe(BUNDLE_KIND);
    expect(result.bundle.rejected).toBe(false);
    expect(result.bundle.draftRelease).toBe(true);
    expect(result.bundle.commit).toBe(COMMIT);
    expect(result.bundle.digest).toBe(DIGEST);
    expect(result.bundle.files['note.txt']).toBe(sha('evidence'));
    expect(result.bundle.approvals.approver).toBe('bob');
  });

  it('fails C when the release is not a draft', () => {
    const phaseA = passingA();
    const phaseB = evaluatePhaseB({
      phaseA,
      approval: passingApproval,
      now: NOW,
    });
    const result = evaluatePhaseC({
      phaseA,
      phaseB,
      draftRelease: false,
      releaseRef: 'v1.4.0',
      version: '1.4.0',
      now: NOW,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('draftRelease=true');
  });

  it('conserves rejection and blocks when A or B failed', () => {
    const phaseA = passingA();
    const phaseB = evaluatePhaseB({
      phaseA,
      approval: null,
      now: NOW,
    });
    const result = evaluatePhaseC({
      phaseA,
      phaseB,
      draftRelease: true,
      releaseRef: 'v1.4.0-draft',
      version: '1.4.0',
      now: NOW,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.rejected).toBe(true);
    expect(result.bundle.rejected).toBe(true);
    expect(result.bundle.rejectionReason).toContain('solicitada');
  });

  it('CLI phase a/b/c: emits reports and bundle with fail-closed exit codes', () => {
    const { dir, inputDir, wafDir, base } = buildFixture();
    const outDir = path.join(dir, 'out');
    const manifestPath = path.join(dir, 'manifest.json');
    const readinessPath = path.join(inputDir, 'readiness.json');
    const waiversPath = path.join(dir, 'waiver-register.json');
    const runRecordPath = path.join(dir, 'run-record.json');
    const qualityPath = path.join(dir, 'quality.json');
    const planPath = path.join(dir, 'plan.json');
    const taskDefPath = path.join(dir, 'task-def.json');
    const deploymentPath = path.join(dir, 'deployment.json');
    const migrationsPath = path.join(dir, 'migrations.json');
    const notesPath = path.join(dir, 'notes.md');
    const changelogPath = path.join(dir, 'CHANGELOG.md');
    fs.writeFileSync(manifestPath, JSON.stringify(base.manifest));
    fs.writeFileSync(waiversPath, JSON.stringify(base.waiverRegister));
    fs.writeFileSync(runRecordPath, JSON.stringify(base.runRecords[0]));
    fs.writeFileSync(qualityPath, JSON.stringify(base.qualityRecord));
    fs.writeFileSync(planPath, JSON.stringify(base.plan));
    fs.writeFileSync(taskDefPath, JSON.stringify(base.taskDefinition));
    fs.writeFileSync(deploymentPath, JSON.stringify(base.deploymentRecord));
    fs.writeFileSync(migrationsPath, JSON.stringify(base.migrations));
    fs.writeFileSync(notesPath, base.releaseNotes);
    fs.writeFileSync(changelogPath, base.changelog);

    const phaseAArgs = [
      '--phase',
      'a',
      '--candidate-commit',
      COMMIT,
      '--candidate-digest',
      DIGEST,
      '--manifest',
      manifestPath,
      '--input',
      inputDir,
      '--run-record',
      runRecordPath,
      '--quality-record',
      qualityPath,
      '--readiness',
      readinessPath,
      '--waiver-register',
      waiversPath,
      '--plan',
      planPath,
      '--task-definition',
      taskDefPath,
      '--waf-manifests',
      wafDir,
      '--deployment-record',
      deploymentPath,
      '--migrations',
      migrationsPath,
      '--version',
      '1.4.0',
      '--release-notes',
      notesPath,
      '--changelog',
      changelogPath,
      '--now',
      NOW,
      '--today',
      TODAY,
      '--author',
      'alice',
      '--approver',
      'bob',
      '--out-dir',
      outDir,
    ];
    const phaseA = runCliResult(phaseAArgs);
    expect(phaseA.status).toBe(0);
    const reportA = JSON.parse(
      fs.readFileSync(path.join(outDir, 'phase-a.json'), 'utf8')
    );
    expect(reportA.verdict).toBe('PASS');
    expect(reportA.stageB.requested).toBe(true);

    const approvalPath = path.join(dir, 'approval.json');
    fs.writeFileSync(approvalPath, JSON.stringify(passingApproval));
    const phaseB = runCliResult([
      '--phase',
      'b',
      '--phase-a',
      path.join(outDir, 'phase-a.json'),
      '--approval-record',
      approvalPath,
      '--now',
      NOW,
      '--out-dir',
      outDir,
    ]);
    expect(phaseB.status).toBe(0);
    const reportB = JSON.parse(
      fs.readFileSync(path.join(outDir, 'phase-b.json'), 'utf8')
    );
    expect(reportB.verdict).toBe('PASS');

    const phaseC = runCliResult([
      '--phase',
      'c',
      '--phase-a',
      path.join(outDir, 'phase-a.json'),
      '--phase-b',
      path.join(outDir, 'phase-b.json'),
      '--draft-release',
      'true',
      '--release-ref',
      'v1.4.0-draft',
      '--version',
      '1.4.0',
      '--now',
      NOW,
      '--out-dir',
      outDir,
    ]);
    expect(phaseC.status).toBe(0);
    const bundle = JSON.parse(
      fs.readFileSync(path.join(outDir, 'release-evidence-bundle.json'), 'utf8')
    );
    expect(bundle.kind).toBe(BUNDLE_KIND);
    expect(bundle.verdict).toBe('PASS');

    // A missing quality record fails closed and writes a rejected bundle.
    const failOutDir = path.join(dir, 'out-fail');
    const failArgs = [...phaseAArgs];
    failArgs[failArgs.indexOf('--quality-record') + 1] = path.join(
      dir,
      'missing-quality.json'
    );
    failArgs[failArgs.indexOf('--out-dir') + 1] = failOutDir;
    const phaseAFail = runCliResult(failArgs);
    expect(phaseAFail.status).toBe(1);
    const phaseBFail = runCliResult([
      '--phase',
      'b',
      '--phase-a',
      path.join(outDir, 'phase-a.json'),
      '--approval-record',
      path.join(dir, 'missing-approval.json'),
      '--now',
      NOW,
      '--out-dir',
      failOutDir,
    ]);
    expect(phaseBFail.status).toBe(1);
    // Copy phase-a.json into fail dir is not needed: use outDir phase-a for C,
    // missing phase-b makes C reject and conserve the bundle.
    const phaseCFail = runCliResult([
      '--phase',
      'c',
      '--phase-a',
      path.join(failOutDir, 'phase-a.json'),
      '--phase-b',
      path.join(failOutDir, 'phase-b.json'),
      '--draft-release',
      'true',
      '--release-ref',
      'v1.4.0-draft',
      '--now',
      NOW,
      '--out-dir',
      failOutDir,
    ]);
    expect(phaseCFail.status).toBe(1);
    const rejected = JSON.parse(
      fs.readFileSync(
        path.join(failOutDir, 'release-evidence-bundle.json'),
        'utf8'
      )
    );
    expect(rejected.rejected).toBe(true);
    expect(rejected.verdict).toBe('FAIL');
  });
});

describe('workflow, template and aggregator wiring', () => {
  const deployRaw = fs.readFileSync(
    path.join(ROOT, '.github/workflows/deploy.yml'),
    'utf8'
  );
  const deploy = parse(deployRaw);

  it('defines cd-stage9-governance-gate with needs, phases A/B/C and evidence upload', () => {
    const job = deploy.jobs['cd-stage9-governance-gate'];
    expect(job).toBeTruthy();
    expect(job.needs).toEqual([
      'deploy-staging',
      'stage9-testing',
      'stage9-performance',
      'stage9-security',
    ]);
    expect(String(job.if)).toContain('always()');
    const text = JSON.stringify(job);
    expect(text).toContain('stage9-governance-gate.mjs');
    expect(text).toContain('--phase a');
    expect(text).toContain('--phase b');
    expect(text).toContain('--phase c');
    expect(text).toContain('evidence-stage9-governance-gate-');
    expect(text).toContain('"retention-days":90');
  });

  it('hooks the gate into the stage9-governance aggregator', () => {
    expect(deploy.jobs['stage9-governance'].needs).toEqual([
      'cd-stage9-evidence-archive',
      'cd-stage9-governance-gate',
    ]);
  });

  it('includes the change request issue template, protected at the end of CODEOWNERS', () => {
    const template = fs.readFileSync(
      path.join(ROOT, '.github/ISSUE_TEMPLATE/change-request.yml'),
      'utf8'
    );
    expect(template).toContain('change-id');
    expect(template).toContain('risk');
    expect(template).toContain('rollback');
    expect(template).toContain('freeze-exception');
    expect(template).toContain('srb');
    const codeowners = fs
      .readFileSync(path.join(ROOT, '.github/CODEOWNERS'), 'utf8')
      .trimEnd()
      .split('\n');
    expect(
      codeowners.some((l) =>
        l.includes('/.github/ISSUE_TEMPLATE/change-request.yml')
      )
    ).toBe(true);
  });
});
