import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  DURABLE_KIND,
  GITHUB_STATE_RETENTION_DAYS,
  MARK_VALUES,
  REPORT_KIND,
  REQUIRED_FIELDS,
  STATE_SEQUENCE,
  buildDeploymentCreateBody,
  buildDeploymentsApiArgs,
  buildDurableCopy,
  buildRetention,
  buildStatusBody,
  buildTransitions,
  classifyProvenance,
  evaluateGate,
  evaluateProvenance,
  resolveFinalState,
  sha256Hex,
  validateRecordFields,
} from './stage10-deployment-event-record.mjs';

const CLI = fileURLToPath(
  new URL('./stage10-deployment-event-record.mjs', import.meta.url)
);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const deploy = parse(
  fs.readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8')
);
const NOW = new Date('2026-12-19T12:00:00Z');
const DIGEST = `sha256:${'a'.repeat(64)}`;
const COMMIT = 'abc123def456';
const MANIFEST = JSON.stringify({ files: [{ path: 'app.tar', sha256: 'x' }] });
const MANIFEST_SHA = sha256Hex(MANIFEST);

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempDir(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deployment-event-'));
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
    startedAt: '2026-12-19T11:00:00.000Z',
    finishedAt: '2026-12-19T11:30:00.000Z',
    commitSha: COMMIT,
    previousDeploySha: 'feedbeef1234',
    digest: DIGEST,
    actor: 'octocat',
    strategy: 'canary',
    stage9RecordRef: 'evidence-stage9-acceptance-verification-1',
    canaryAnalysisRun: 'evidence-stage10-canary-analysis-rollback-1',
    iacPlanRef: 'evidence-stage10-iac-apply-1',
    migrationExpandRef: 'evidence-stage10-db-expand-1',
    smokeResult: 'PASS',
    mark: 'none',
    changeId: 'PR#42',
    ...overrides,
  };
}

function fakeRunner(attestation = { ok: true, data: {}, error: null }) {
  const calls = [];
  let nextId = 100;
  const runner = (request) => {
    calls.push(request);
    if (request.kind === 'attestation-verify') return attestation;
    if (request.kind === 'deployment-create') {
      nextId += 1;
      return { ok: true, data: { id: nextId }, error: null };
    }
    return { ok: true, data: {}, error: null };
  };
  return { runner, calls };
}

function runCli(args, env = {}) {
  try {
    const stdout = execFileSync(process.execPath, [CLI, ...args], {
      cwd: ROOT,
      stdio: 'pipe',
      env: {
        ...process.env,
        GITHUB_REPOSITORY: '',
        GITHUB_SHA: '',
        GITHUB_ACTOR: '',
        STAGE10_DEPLOY_OUTCOME: '',
        STAGE10_COMMIT_SHA: '',
        STAGE10_DEPLOY_DIGEST: '',
        STAGE10_CANDIDATE_DIGEST: '',
        STAGE10_ACTOR: '',
        STAGE10_STRATEGY: '',
        STAGE10_STAGE9_RECORD_REF: '',
        STAGE10_CANARY_ANALYSIS_RUN: '',
        STAGE10_IAC_PLAN_REF: '',
        STAGE10_MIGRATION_EXPAND_REF: '',
        STAGE10_SMOKE_RESULT: '',
        STAGE10_MARK: '',
        STAGE10_CHANGE_ID: '',
        STAGE10_PREVIOUS_DEPLOY_SHA: '',
        STAGE10_REPO_VISIBILITY: '',
        STAGE10_GH_PLAN: '',
        STAGE10_EVIDENCE_MANIFEST: '',
        STAGE10_EVIDENCE_MANIFEST_SHA256: '',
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

describe('procedencia condicional (task 1.5, D5, task 2.3)', () => {
  it('uses attestation for a public repo', () => {
    expect(
      classifyProvenance({ repoVisibility: 'public', plan: 'free' }).mode
    ).toBe('attestation');
  });

  it('uses attestation for GitHub Enterprise Cloud even when private', () => {
    expect(
      classifyProvenance({
        repoVisibility: 'private',
        plan: 'enterprise-cloud',
      }).mode
    ).toBe('attestation');
    expect(
      classifyProvenance({ repoVisibility: 'internal', plan: 'ghec' }).mode
    ).toBe('attestation');
  });

  it('uses digest + manifest SHA-256 for a private Free repo', () => {
    const result = classifyProvenance({
      repoVisibility: 'private',
      plan: 'free',
    });
    expect(result.mode).toBe('digest-sha256');
    expect(result.reason).toContain('sin attestation');
  });

  it('defaults unknown visibility to digest + SHA-256 (no attestation)', () => {
    expect(classifyProvenance({}).mode).toBe('digest-sha256');
  });

  it('computes the manifest SHA-256 in digest-sha256 mode', () => {
    const dir = tempDir({ 'evidence-manifest.json': MANIFEST });
    const result = evaluateProvenance({
      repoVisibility: 'private',
      plan: 'free',
      digest: DIGEST,
      manifestPath: path.join(dir, 'evidence-manifest.json'),
    });
    expect(result.status).toBe('PASS');
    expect(result.mechanism).toBe('digest+sha256');
    expect(result.manifestSha256).toBe(MANIFEST_SHA);
  });

  it('fails closed when the manifest is missing in digest-sha256 mode', () => {
    const result = evaluateProvenance({
      repoVisibility: 'private',
      plan: 'free',
      digest: DIGEST,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('manifiesto ausente');
  });

  it('runs gh attestation verify in attestation mode', () => {
    const { runner, calls } = fakeRunner();
    const result = evaluateProvenance({
      repoVisibility: 'public',
      plan: 'free',
      digest: DIGEST,
      repo: 'owner/repo',
      runner,
    });
    expect(result.status).toBe('PASS');
    expect(result.mechanism).toBe('attestation');
    expect(result.verified).toBe(true);
    expect(calls[0].kind).toBe('attestation-verify');
    expect(calls[0].args).toEqual([
      'attestation',
      'verify',
      DIGEST,
      '--repo',
      'owner/repo',
    ]);
  });

  it('fails closed when attestation verify fails', () => {
    const { runner } = fakeRunner({ ok: false, error: 'no attestation' });
    const result = evaluateProvenance({
      repoVisibility: 'public',
      plan: 'free',
      digest: DIGEST,
      repo: 'owner/repo',
      runner,
    });
    expect(result.status).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('attestation verify fallo');
  });
});

describe('campos obligatorios (task 1.4, D4, task 2.3)', () => {
  it('lists all mandatory fields', () => {
    expect(REQUIRED_FIELDS).toEqual(
      expect.arrayContaining([
        'startedAt',
        'finishedAt',
        'commitSha',
        'previousDeploySha',
        'digest',
        'actor',
        'strategy',
        'stage9RecordRef',
        'canaryAnalysisRun',
        'iacPlanRef',
        'migrationExpandRef',
        'smokeResult',
        'finalResult',
        'mark',
        'changeId',
      ])
    );
  });

  it('accepts a complete record', () => {
    expect(
      validateRecordFields({ ...validRecord(), finalResult: 'success' })
    ).toEqual([]);
  });

  it('reports every missing mandatory field', () => {
    const record = { ...validRecord(), finalResult: 'success' };
    delete record.actor;
    delete record.changeId;
    const errors = validateRecordFields(record);
    expect(errors.join(' ')).toContain('actor');
    expect(errors.join(' ')).toContain('changeId');
  });

  it('rejects an invalid mark', () => {
    const errors = validateRecordFields({
      ...validRecord(),
      mark: 'bogus',
      finalResult: 'success',
    });
    expect(errors.join(' ')).toContain('mark invalido');
  });

  it('accepts every allowed mark', () => {
    for (const mark of MARK_VALUES) {
      expect(
        validateRecordFields({ ...validRecord(), mark, finalResult: 'success' })
      ).toEqual([]);
    }
  });

  it('rejects finishedAt before startedAt', () => {
    const errors = validateRecordFields({
      ...validRecord(),
      startedAt: '2026-12-19T12:00:00.000Z',
      finishedAt: '2026-12-19T11:00:00.000Z',
      finalResult: 'success',
    });
    expect(errors.join(' ')).toContain('finishedAt es anterior');
  });

  it('rejects an invalid commit SHA', () => {
    const errors = validateRecordFields({
      ...validRecord(),
      commitSha: 'not-a-sha',
      finalResult: 'success',
    });
    expect(errors.join(' ')).toContain('commitSha invalido');
  });
});

describe('Deployments API (task 1.2, D2)', () => {
  it('creates a deployment with required_contexts: [] and auto_merge: false', () => {
    const body = buildDeploymentCreateBody({
      ref: COMMIT,
      environment: 'production',
    });
    expect(body.required_contexts).toEqual([]);
    expect(body.auto_merge).toBe(false);
    expect(body.ref).toBe(COMMIT);
    expect(body.production_environment).toBe(true);
  });

  it('builds status bodies and gh api args', () => {
    expect(buildStatusBody({ state: 'in_progress' }).state).toBe('in_progress');
    const args = buildDeploymentsApiArgs(
      { method: 'POST', endpoint: 'repos/o/r/deployments' },
      '/tmp/payload.json'
    );
    expect(args).toEqual([
      'api',
      '--method',
      'POST',
      'repos/o/r/deployments',
      '--input',
      '/tmp/payload.json',
    ]);
  });
});

describe('estados y transiciones (task 1.3, D3)', () => {
  it('keeps the documented state sequence', () => {
    expect(STATE_SEQUENCE).toEqual([
      'in_progress',
      'success',
      'failure',
      'inactive',
    ]);
  });

  it('resolves success only for a successful deploy with passing provenance', () => {
    expect(
      resolveFinalState({ outcome: 'success', provenance: { status: 'PASS' } })
        .state
    ).toBe('success');
    expect(
      resolveFinalState({ outcome: 'failure', provenance: { status: 'PASS' } })
        .state
    ).toBe('failure');
    expect(
      resolveFinalState({
        outcome: 'cancelled',
        provenance: { status: 'PASS' },
      }).state
    ).toBe('failure');
    expect(
      resolveFinalState({ outcome: 'success', provenance: { status: 'FAIL' } })
        .state
    ).toBe('failure');
  });

  it('runs in_progress then success/failure', () => {
    const transitions = buildTransitions({ finalState: 'success' });
    expect(transitions.statuses).toEqual([
      { phase: 'start', state: 'in_progress' },
      { phase: 'final', state: 'success' },
    ]);
    expect(buildTransitions({ finalState: 'failure' }).statuses[1].state).toBe(
      'failure'
    );
  });

  it('marks previous successful deployments inactive on success', () => {
    const transitions = buildTransitions({
      finalState: 'success',
      previousDeployments: [
        { id: 10, state: 'success' },
        { id: 11, state: 'failure' },
      ],
    });
    expect(transitions.previousInactive).toEqual([
      { deploymentId: 10, previousState: 'success', state: 'inactive' },
    ]);
  });

  it('does not mark previous deployments inactive on failure', () => {
    const transitions = buildTransitions({
      finalState: 'failure',
      previousDeployments: [{ id: 10, state: 'success' }],
    });
    expect(transitions.previousInactive).toEqual([]);
  });
});

describe('retencion y copia durable (task 1.6, D6)', () => {
  it('keeps 90 days in GitHub and references Stage 9 archive and Stage 11 export', () => {
    const retention = buildRetention({
      stage9RecordRef: 'evidence-stage9-acceptance-verification-1',
      stage11ExportRef: 'stage11-dora-export-1',
    });
    expect(retention.githubStateRetentionDays).toBe(
      GITHUB_STATE_RETENTION_DAYS
    );
    expect(retention.githubStateRetentionDays).toBe(90);
    expect(retention.durableCopy.stage9Archive).toBe(
      'evidence-stage9-acceptance-verification-1'
    );
    expect(retention.durableCopy.stage11Export).toBe('stage11-dora-export-1');
  });

  it('computes the durable copy record SHA-256', () => {
    const record = { ...validRecord(), finalResult: 'success' };
    const copy = buildDurableCopy({
      record,
      retention: buildRetention({ stage9RecordRef: 'ref' }),
      archivedAt: NOW.toISOString(),
    });
    expect(copy.kind).toBe(DURABLE_KIND);
    expect(copy.recordSha256).toBe(sha256Hex(JSON.stringify(record)));
    expect(copy.retention.durableCopy.stage9Archive).toBe('ref');
  });
});

describe('evaluateGate (tasks 1.1-1.7, 2.1, 2.2)', () => {
  it('smoke: deploy success -> record success with all fields (task 2.1)', () => {
    const { runner, calls } = fakeRunner();
    const report = evaluateGate({
      repo: 'owner/repo',
      outcome: 'success',
      record: validRecord(),
      repoVisibility: 'private',
      plan: 'free',
      manifestSha256: MANIFEST_SHA,
      previousDeployments: [{ id: 55, state: 'success' }],
      now: NOW,
      runner,
    });
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.state).toBe('success');
    expect(report.record.finalResult).toBe('success');
    for (const field of REQUIRED_FIELDS) {
      expect(report.record[field]).toBeTruthy();
    }
    expect(report.provenance.mechanism).toBe('digest+sha256');
    expect(report.provenance.manifestSha256).toBe(MANIFEST_SHA);
    expect(report.durableCopy?.kind).toBe(DURABLE_KIND);
    const kinds = calls.map((call) => call.kind);
    expect(kinds).toEqual([
      'deployment-create',
      'deployment-status',
      'deployment-status',
      'deployment-status',
    ]);
    expect(calls[0].body.required_contexts).toEqual([]);
    expect(calls[0].body.auto_merge).toBe(false);
    expect(calls[1].body.state).toBe('in_progress');
    expect(calls[2].body.state).toBe('success');
    expect(calls[3].endpoint).toBe('repos/owner/repo/deployments/55/statuses');
    expect(calls[3].body.state).toBe('inactive');
  });

  it('smoke: deploy failure -> record failure written (task 2.2)', () => {
    const { runner, calls } = fakeRunner();
    const report = evaluateGate({
      repo: 'owner/repo',
      outcome: 'failure',
      record: validRecord({ smokeResult: 'FAIL' }),
      repoVisibility: 'private',
      plan: 'free',
      manifestSha256: MANIFEST_SHA,
      previousDeployments: [{ id: 55, state: 'success' }],
      now: NOW,
      runner,
    });
    expect(report.state).toBe('failure');
    expect(report.verdict).toBe('FAIL');
    expect(report.record.finalResult).toBe('failure');
    expect(report.durableCopy).toBeTruthy();
    const statuses = calls
      .filter((call) => call.kind === 'deployment-status')
      .map((call) => call.body.state);
    expect(statuses).toEqual(['in_progress', 'failure']);
  });

  it('aborted deploy (cancelled) writes a failure record with a warning', () => {
    const { runner } = fakeRunner();
    const report = evaluateGate({
      repo: 'owner/repo',
      outcome: 'cancelled',
      record: validRecord(),
      repoVisibility: 'private',
      plan: 'free',
      manifestSha256: MANIFEST_SHA,
      now: NOW,
      runner,
    });
    expect(report.state).toBe('failure');
    expect(report.warnings.join(' ')).toContain('abortado');
    expect(report.durableCopy).toBeTruthy();
  });

  it('rollback -> mark rollback and previous deployment inactive', () => {
    const { runner, calls } = fakeRunner();
    const report = evaluateGate({
      repo: 'owner/repo',
      outcome: 'success',
      record: validRecord({ mark: 'rollback' }),
      repoVisibility: 'private',
      plan: 'free',
      manifestSha256: MANIFEST_SHA,
      previousDeployments: [{ id: 55, state: 'success' }],
      now: NOW,
      runner,
    });
    expect(report.record.mark).toBe('rollback');
    expect(report.transitions.previousInactive).toEqual([
      { deploymentId: 55, previousState: 'success', state: 'inactive' },
    ]);
    expect(report.deployments.inactive[0].ok).toBe(true);
    expect(calls.at(-1).body.state).toBe('inactive');
  });

  it('private Free repo uses digest + SHA-256 without attestation', () => {
    const { runner, calls } = fakeRunner();
    const report = evaluateGate({
      repo: 'owner/repo',
      outcome: 'success',
      record: validRecord(),
      repoVisibility: 'private',
      plan: 'free',
      manifestSha256: MANIFEST_SHA,
      now: NOW,
      runner,
    });
    expect(report.provenance.mode).toBe('digest-sha256');
    expect(calls.some((call) => call.kind === 'attestation-verify')).toBe(
      false
    );
  });

  it('missing mandatory field blocks record creation (fail-closed)', () => {
    const { runner, calls } = fakeRunner();
    const record = validRecord();
    delete record.actor;
    const report = evaluateGate({
      repo: 'owner/repo',
      outcome: 'success',
      record,
      repoVisibility: 'private',
      plan: 'free',
      manifestSha256: MANIFEST_SHA,
      now: NOW,
      runner,
    });
    expect(report.verdict).toBe('FAIL');
    expect(report.errors.join(' ')).toContain('actor');
    expect(calls).toEqual([]);
    expect(report.durableCopy).toBeNull();
  });

  it('dry-run plans the API calls without executing them', () => {
    const { runner, calls } = fakeRunner();
    const report = evaluateGate({
      repo: 'owner/repo',
      outcome: 'success',
      record: validRecord(),
      repoVisibility: 'private',
      plan: 'free',
      manifestSha256: MANIFEST_SHA,
      previousDeployments: [{ id: 55, state: 'success' }],
      now: NOW,
      dryRun: true,
      runner,
    });
    expect(report.verdict).toBe('PASS');
    expect(calls).toEqual([]);
    expect(report.deployments.planned.create.body.required_contexts).toEqual(
      []
    );
    expect(report.deployments.planned.create.body.auto_merge).toBe(false);
    expect(report.deployments.planned.previousInactive).toHaveLength(1);
    expect(report.durableCopy).toBeNull();
  });

  it('attestation failure keeps the audit record but fails the verdict', () => {
    const { runner, calls } = fakeRunner({ ok: false, error: 'bad signature' });
    const report = evaluateGate({
      repo: 'owner/repo',
      outcome: 'success',
      record: validRecord(),
      repoVisibility: 'public',
      plan: 'free',
      now: NOW,
      runner,
    });
    expect(report.state).toBe('failure');
    expect(report.verdict).toBe('FAIL');
    expect(report.deployments.created.ok).toBe(true);
    expect(calls.some((call) => call.kind === 'deployment-create')).toBe(true);
  });
});

describe('CLI (tasks 1.1-1.7)', () => {
  function validArgs(out, extra = []) {
    return [
      '--repo',
      'owner/repo',
      '--outcome',
      'success',
      '--commit-sha',
      COMMIT,
      '--previous-deploy-sha',
      'feedbeef1234',
      '--digest',
      DIGEST,
      '--actor',
      'octocat',
      '--strategy',
      'canary',
      '--stage9-record-ref',
      'evidence-stage9-acceptance-verification-1',
      '--canary-analysis-run',
      'evidence-stage10-canary-analysis-rollback-1',
      '--iac-plan-ref',
      'N/A',
      '--migration-expand-ref',
      'evidence-stage10-db-expand-1',
      '--smoke-result',
      'PASS',
      '--mark',
      'none',
      '--change-id',
      'PR#42',
      '--manifest-sha',
      MANIFEST_SHA,
      '--dry-run',
      '--now',
      NOW.toISOString(),
      '--out',
      out,
      ...extra,
    ];
  }

  it('dry-run success exits 0 and writes the complete record', () => {
    const dir = tempDir();
    const out = path.join(dir, 'report.json');
    const result = runCli(validArgs(out, ['--manifest-sha', MANIFEST_SHA]), {
      STAGE10_EVIDENCE_MANIFEST_SHA256: MANIFEST_SHA,
    });
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.state).toBe('success');
    expect(report.provenance.manifestSha256).toBe(MANIFEST_SHA);
    for (const field of REQUIRED_FIELDS) {
      expect(report.record[field]).toBeTruthy();
    }
  });

  it('CLI failure outcome exits 1 and still writes the failure record', () => {
    const dir = tempDir();
    const out = path.join(dir, 'report.json');
    const args = validArgs(out, ['--outcome', 'failure']);
    const result = runCli(args, {
      STAGE10_EVIDENCE_MANIFEST_SHA256: MANIFEST_SHA,
    });
    expect(result.code).toBe(1);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.state).toBe('failure');
    expect(report.record.finalResult).toBe('failure');
  });

  it('CLI reads manifest file and computes SHA-256 for private Free repo', () => {
    const dir = tempDir({ 'evidence-manifest.json': MANIFEST });
    const out = path.join(dir, 'report.json');
    const result = runCli(
      validArgs(out, ['--manifest', path.join(dir, 'evidence-manifest.json')])
    );
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.provenance.manifestSha256).toBe(MANIFEST_SHA);
  });

  it('CLI fails closed (exit 1) when the private manifest is missing', () => {
    const dir = tempDir();
    const out = path.join(dir, 'report.json');
    const args = validArgs(out).filter(
      (item, index, list) =>
        item !== '--manifest-sha' && list[index - 1] !== '--manifest-sha'
    );
    const result = runCli(args);
    expect(result.code).toBe(1);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.provenance.status).toBe('FAIL');
  });

  it('CLI previous-deployment-id marks the previous deployment inactive (dry-run)', () => {
    const dir = tempDir();
    const out = path.join(dir, 'report.json');
    const result = runCli(
      validArgs(out, ['--previous-deployment-id', '55:success']),
      { STAGE10_EVIDENCE_MANIFEST_SHA256: MANIFEST_SHA }
    );
    expect(result.code).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.deployments.planned.previousInactive).toEqual([
      { deploymentId: 55, previousState: 'success', state: 'inactive' },
    ]);
  });
});

describe('wiring en deploy.yml (task 1.1, 1.8)', () => {
  it('defines the real job with if: always() and needs', () => {
    const job = deploy.jobs['cd-stage10-deployment-event-record'];
    expect(job).toBeTruthy();
    expect(job.if).toBe('always()');
    expect(job.needs).toEqual([
      'testing-production-smoke',
      'cd-stage10-immutable-release',
    ]);
    expect(job.permissions).toMatchObject({
      contents: 'read',
      deployments: 'write',
      attestations: 'read',
    });
    const scriptStep = job.steps.find(
      (step) =>
        typeof step.run === 'string' &&
        step.run.includes('scripts/ci/stage10-deployment-event-record.mjs')
    );
    expect(scriptStep).toBeTruthy();
    expect(scriptStep.run).toContain('evidence-manifest.json');
    const upload = job.steps.find((step) =>
      String(step.uses ?? '').startsWith('actions/upload-artifact@')
    );
    expect(upload?.with?.name).toBe(
      'evidence-stage10-deployment-event-record-${{ github.run_id }}'
    );
    expect(upload?.with?.['retention-days']).toBe(90);
  });

  it('declares membership in stage10-deploy-governance', () => {
    const aggregator = deploy.jobs['stage10-deploy-governance'];
    expect(aggregator.needs).toContain('cd-stage10-deployment-event-record');
  });
});
