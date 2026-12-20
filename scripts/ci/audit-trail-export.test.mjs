import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { parse } from 'yaml';
import { afterAll, describe, expect, it, vi } from 'vitest';
import {
  AUDIT_LOG_GAP,
  EVIDENCE_SECTIONS,
  MANIFEST_KIND,
  MANIFEST_NAME,
  OBJECT_LOCK_MODES,
  REPORT_KIND,
  buildManifest,
  buildUploadPlan,
  collectGithubAudit,
  exportAuditTrail,
  loadEvidence,
  sha256,
  validateStorageConfig,
} from './audit-trail-export.mjs';
import { RECOVERY_KIND, recoverAuditTrail } from './audit-trail-recovery.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const EXPORT_CLI = path.join(ROOT, 'scripts', 'ci', 'audit-trail-export.mjs');
const RECOVERY_CLI = path.join(
  ROOT,
  'scripts',
  'ci',
  'audit-trail-recovery.mjs'
);
const WORKFLOW_TEXT = fs.readFileSync(
  path.join(ROOT, '.github', 'workflows', 'audit-trail-export.yml'),
  'utf8'
);
const WORKFLOW = parse(WORKFLOW_TEXT);
const NOW = new Date('2026-12-20T12:00:00Z');
const NOW_ISO = NOW.toISOString();
const STORAGE = {
  bucket: 'project-one-audit-trail',
  prefix: 'audit-trail/2026/12/20/run-1',
  objectLockMode: 'GOVERNANCE',
  retainUntil: '2034-01-01T00:00:00Z',
};

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs)
    fs.rmSync(dir, { recursive: true, force: true });
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'audit-trail-'));
  createdDirs.push(dir);
  return dir;
}

function evidenceFixture() {
  return {
    gitHistory: [
      {
        sha: 'abc123',
        signed: true,
        author: 'dev',
        date: '2026-12-19T10:00:00Z',
      },
    ],
    approvalsWaivers: [
      { id: 'AP-1', environment: 'production', approvedBy: 'release-lead' },
    ],
    deploymentEvents: [
      { id: 'D-1', environment: 'production', status: 'success' },
    ],
    incidents: [{ id: 'INC-1', severity: 'low', status: 'closed' }],
    cloudTrail: [{ eventId: 'CT-1', eventName: 'UpdateService' }],
  };
}

function writeEvidence(dir, fixture = evidenceFixture()) {
  const file = path.join(dir, 'evidence.json');
  fs.writeFileSync(file, JSON.stringify(fixture));
  return file;
}

function mockFetch({
  runs = [],
  logs = {},
  auditLog = [],
  failRuns = false,
} = {}) {
  return vi.fn(async (url) => {
    if (url.includes('/actions/runs?') || url.includes('/actions/runs&')) {
      if (failRuns) return { ok: false, status: 500, json: async () => ({}) };
      return {
        ok: true,
        status: 200,
        json: async () => ({ workflow_runs: runs }),
      };
    }
    const logMatch = url.match(/\/actions\/runs\/(\d+)\/logs$/);
    if (logMatch) {
      const text = logs[logMatch[1]];
      if (text === undefined)
        return { ok: false, status: 410, text: async () => '' };
      return { ok: true, status: 200, text: async () => text };
    }
    if (url.includes('/audit-log')) {
      return { ok: true, status: 200, json: async () => auditLog };
    }
    throw new Error(`unexpected url ${url}`);
  });
}

describe('manifest and SHA-256 (task 1.3)', () => {
  it('builds a manifest with sha256 and bytes for every file', () => {
    const files = { 'b.json': '{"b":1}\n', 'a.json': '{"a":1}\n' };
    const manifest = buildManifest({
      files,
      generatedAt: NOW_ISO,
      gaps: [],
      storage: null,
    });
    expect(manifest.kind).toBe(MANIFEST_KIND);
    expect(manifest.generatedAt).toBe(NOW_ISO);
    expect(manifest.files.map((f) => f.path)).toEqual(['a.json', 'b.json']);
    for (const entry of manifest.files) {
      expect(entry.sha256).toBe(sha256(files[entry.path]));
      expect(entry.bytes).toBe(Buffer.byteLength(files[entry.path], 'utf8'));
    }
  });

  it('changes the hash when a file changes', () => {
    expect(sha256('one')).not.toBe(sha256('two'));
  });
});

describe('evidence and audit log gap (task 1.2)', () => {
  it('loads all evidence sections', () => {
    const dir = tmpDir();
    const loaded = loadEvidence(writeEvidence(dir));
    expect(Object.keys(loaded.files).sort()).toEqual(
      EVIDENCE_SECTIONS.map((s) => s.file).sort()
    );
    expect(loaded.gaps).toEqual([]);
  });

  it('records gaps for missing evidence sections', () => {
    const dir = tmpDir();
    const file = path.join(dir, 'partial.json');
    fs.writeFileSync(file, JSON.stringify({ gitHistory: [] }));
    const loaded = loadEvidence(file);
    expect(Object.keys(loaded.files)).toEqual(['git-history.json']);
    expect(loaded.gaps).toHaveLength(EVIDENCE_SECTIONS.length - 1);
  });

  it('records gaps when no evidence input is supplied', () => {
    const loaded = loadEvidence(undefined);
    expect(loaded.files).toEqual({});
    expect(loaded.gaps).toHaveLength(EVIDENCE_SECTIONS.length);
  });

  it('throws on unreadable or invalid evidence', () => {
    const dir = tmpDir();
    expect(() => loadEvidence(path.join(dir, 'missing.json'))).toThrow();
    const bad = path.join(dir, 'bad.json');
    fs.writeFileSync(bad, '[]');
    expect(() => loadEvidence(bad)).toThrow(/object/);
  });

  it('polls Actions runs and logs and documents the Free/Team audit log gap', async () => {
    const fetchImpl = mockFetch({
      runs: [{ id: 101 }, { id: 102 }],
      logs: { 101: 'log one' },
    });
    const result = await collectGithubAudit({
      repo: 'owner/repo',
      token: 't',
      org: 'owner',
      enterprise: false,
      days: 1,
      now: NOW,
      fetchImpl,
    });
    expect(result.files['actions-runs.json']).toHaveLength(2);
    expect(result.files['actions-logs.json']['101']).toBe('log one');
    expect(result.files['actions-logs.json']['102']).toMatch(/unavailable/);
    expect(result.files['audit-log-gap.json']).toMatchObject(AUDIT_LOG_GAP);
    expect(result.gaps).toContainEqual(AUDIT_LOG_GAP);
    expect(fetchImpl.mock.calls[0][0]).toContain(
      '/repos/owner/repo/actions/runs'
    );
    expect(fetchImpl.mock.calls[0][0]).toContain('created=');
  });

  it('polls the GitHub Enterprise audit log when enterprise is true', async () => {
    const fetchImpl = mockFetch({
      runs: [],
      auditLog: [{ action: 'repo.access', actor: 'dev' }],
    });
    const result = await collectGithubAudit({
      repo: 'owner/repo',
      token: 't',
      org: 'owner',
      enterprise: true,
      now: NOW,
      fetchImpl,
    });
    expect(result.files['audit-log.json']).toEqual([
      { action: 'repo.access', actor: 'dev' },
    ]);
    expect(result.files['audit-log-gap.json']).toBeUndefined();
    expect(result.gaps).toEqual([]);
    expect(
      fetchImpl.mock.calls.some(([url]) =>
        url.includes('/orgs/owner/audit-log')
      )
    ).toBe(true);
  });

  it('throws when GitHub API fails or inputs are missing', async () => {
    await expect(
      collectGithubAudit({
        repo: 'owner/repo',
        token: 't',
        now: NOW,
        fetchImpl: mockFetch({ failRuns: true }),
      })
    ).rejects.toThrow(/500/);
    await expect(
      collectGithubAudit({ token: 't', now: NOW, fetchImpl: mockFetch() })
    ).rejects.toThrow(/repo and token/);
    await expect(
      collectGithubAudit({
        repo: 'owner/repo',
        token: 't',
        enterprise: true,
        now: NOW,
        fetchImpl: mockFetch(),
      })
    ).rejects.toThrow(/org/);
  });
});

describe('immutable storage plan (task 1.1)', () => {
  it('builds an Object Lock upload plan for every file', () => {
    const manifest = buildManifest({
      files: { 'a.json': '{"a":1}\n', 'b.json': '{"b":1}\n' },
      generatedAt: NOW_ISO,
    });
    const plan = buildUploadPlan({
      manifest,
      ...STORAGE,
    });
    expect(plan.immutable).toBe(true);
    expect(plan.bucket).toBe(STORAGE.bucket);
    expect(plan.objects).toHaveLength(2);
    expect(plan.objects[0]).toMatchObject({
      key: `${STORAGE.prefix}/a.json`,
      objectLockMode: 'GOVERNANCE',
      retainUntil: STORAGE.retainUntil,
      sha256: manifest.files[0].sha256,
    });
  });

  it('validates bucket, prefix, object lock mode, and retain-until', () => {
    expect(validateStorageConfig({ ...STORAGE, now: NOW })).toEqual([]);
    expect(
      validateStorageConfig({
        ...STORAGE,
        bucket: '',
        prefix: '',
        objectLockMode: 'NONE',
        retainUntil: '2020-01-01T00:00:00Z',
        now: NOW,
      }).length
    ).toBeGreaterThanOrEqual(4);
    expect(OBJECT_LOCK_MODES).toEqual(['GOVERNANCE', 'COMPLIANCE']);
  });
});

describe('exportAuditTrail (task 1.2, 1.3)', () => {
  it('exports evidence, writes the manifest, and returns a PASS report', async () => {
    const dir = tmpDir();
    const evidencePath = writeEvidence(dir);
    const outDir = path.join(dir, 'export');
    const out = path.join(dir, 'report.json');
    const result = await exportAuditTrail({
      evidencePath,
      outDir,
      out,
      now: NOW,
      storage: STORAGE,
    });
    expect(result.code).toBe(0);
    expect(result.report.kind).toBe(REPORT_KIND);
    expect(result.report.fileCount).toBe(EVIDENCE_SECTIONS.length + 1);
    expect(result.report.sources).toContain('git-history.json');
    expect(result.report.sources).toContain('audit-log-gap.json');
    expect(result.report.storage).toMatchObject({
      ...STORAGE,
      immutable: true,
    });
    const manifest = JSON.parse(
      fs.readFileSync(path.join(outDir, MANIFEST_NAME), 'utf8')
    );
    expect(manifest.storage.objectLockMode).toBe('GOVERNANCE');
    for (const entry of manifest.files) {
      const content = fs.readFileSync(path.join(outDir, entry.path));
      expect(sha256(content)).toBe(entry.sha256);
    }
    expect(result.uploadPlan.objects).toHaveLength(manifest.files.length);
    expect(fs.existsSync(out)).toBe(true);
  });

  it('exports GitHub polling data with fetch mock', async () => {
    const dir = tmpDir();
    const outDir = path.join(dir, 'export');
    const fetchImpl = mockFetch({
      runs: [{ id: 7 }],
      logs: { 7: 'log seven' },
    });
    const result = await exportAuditTrail({
      github: { repo: 'owner/repo', token: 't', org: 'owner' },
      outDir,
      out: path.join(dir, 'report.json'),
      now: NOW,
      storage: STORAGE,
      fetchImpl,
    });
    expect(result.code).toBe(0);
    expect(result.report.sources).toContain('actions-runs.json');
    expect(result.report.sources).toContain('actions-logs.json');
    expect(result.report.gaps).toContainEqual(AUDIT_LOG_GAP);
  });

  it('uploads every object plus the manifest with Object Lock args', async () => {
    const dir = tmpDir();
    const calls = [];
    const result = await exportAuditTrail({
      evidencePath: writeEvidence(dir),
      outDir: path.join(dir, 'export'),
      out: path.join(dir, 'report.json'),
      now: NOW,
      storage: STORAGE,
      upload: true,
      execImpl: (cmd, args) => calls.push([cmd, ...args]),
    });
    expect(result.code).toBe(0);
    expect(result.report.uploaded).toBe(true);
    expect(calls).toHaveLength(result.manifest.files.length + 1);
    for (const [cmd, ...args] of calls) {
      expect(cmd).toBe('aws');
      expect(args.slice(0, 4)).toEqual([
        's3api',
        'put-object',
        '--bucket',
        STORAGE.bucket,
      ]);
      expect(args).toContain('--object-lock-mode');
      expect(args).toContain('GOVERNANCE');
      expect(args).toContain('--object-lock-retain-until-date');
      expect(args[args.length - 1]).toBe(STORAGE.retainUntil);
    }
    expect(calls[calls.length - 1]).toContain(
      `${STORAGE.prefix}/manifest.json`
    );
  });

  it('returns exit 1 when upload or GitHub fails', async () => {
    const dir = tmpDir();
    const failedUpload = await exportAuditTrail({
      evidencePath: writeEvidence(dir),
      outDir: path.join(dir, 'export'),
      out: path.join(dir, 'report.json'),
      now: NOW,
      storage: STORAGE,
      upload: true,
      execImpl: () => {
        throw new Error('AccessDenied');
      },
    });
    expect(failedUpload.code).toBe(1);
    expect(failedUpload.error).toMatch(/Upload failed/);
    const failedGithub = await exportAuditTrail({
      github: { repo: 'owner/repo', token: 't', org: 'owner' },
      outDir: path.join(dir, 'export2'),
      out: path.join(dir, 'report2.json'),
      now: NOW,
      storage: STORAGE,
      fetchImpl: mockFetch({ failRuns: true }),
    });
    expect(failedGithub.code).toBe(1);
  });

  it('returns exit 2 on invalid storage or upload without storage', async () => {
    const dir = tmpDir();
    const invalid = await exportAuditTrail({
      evidencePath: writeEvidence(dir),
      outDir: path.join(dir, 'export'),
      out: path.join(dir, 'report.json'),
      now: NOW,
      storage: { ...STORAGE, objectLockMode: 'NONE' },
    });
    expect(invalid.code).toBe(2);
    const noStorage = await exportAuditTrail({
      evidencePath: writeEvidence(dir),
      outDir: path.join(dir, 'export'),
      out: path.join(dir, 'report.json'),
      now: NOW,
      upload: true,
    });
    expect(noStorage.code).toBe(2);
  });
});

describe('recovery test + hash verification (task 1.4)', () => {
  async function makeExport() {
    const dir = tmpDir();
    const outDir = path.join(dir, 'export');
    const result = await exportAuditTrail({
      evidencePath: writeEvidence(dir),
      outDir,
      out: path.join(dir, 'report.json'),
      now: NOW,
      storage: STORAGE,
    });
    expect(result.code).toBe(0);
    return { dir, outDir };
  }

  it('verifies hashes and validates restore capability', async () => {
    const { outDir, dir } = await makeExport();
    const restoreDir = path.join(dir, 'restore');
    const result = recoverAuditTrail({
      dir: outDir,
      restoreDir,
      now: NOW,
    });
    expect(result.verdict).toBe('PASS');
    expect(result.errors).toEqual([]);
    expect(result.checks.manifest).toBe(true);
    expect(result.checks.hashes).toBe(true);
    expect(result.checks.completeness).toBe(true);
    expect(result.checks.storage).toBe(true);
    expect(result.checks.restore).toBe(true);
    expect(result.restore.verified).toBe(true);
    expect(result.restore.restored).toBe(result.filesVerified);
    expect(fs.existsSync(path.join(restoreDir, MANIFEST_NAME))).toBe(true);
  });

  it('fails when a file is tampered with', async () => {
    const { outDir } = await makeExport();
    fs.writeFileSync(
      path.join(outDir, 'git-history.json'),
      '[{"tampered":true}]\n'
    );
    const result = recoverAuditTrail({ dir: outDir, now: NOW });
    expect(result.verdict).toBe('FAIL');
    expect(result.checks.hashes).toBe(false);
    expect(result.errors.join(' ')).toMatch(
      /hash mismatch for git-history\.json/
    );
  });

  it('fails when a file is missing or unexpected', async () => {
    const { outDir } = await makeExport();
    const removed = path.join(outDir, 'incidents.json');
    const content = fs.readFileSync(removed);
    fs.unlinkSync(removed);
    let result = recoverAuditTrail({ dir: outDir, now: NOW });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toMatch(/missing file incidents\.json/);
    fs.writeFileSync(removed, content);
    fs.writeFileSync(path.join(outDir, 'extra.json'), '{}');
    result = recoverAuditTrail({ dir: outDir, now: NOW });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toMatch(/unexpected file extra\.json/);
  });

  it('fails when the manifest is missing or invalid', async () => {
    const { outDir } = await makeExport();
    fs.unlinkSync(path.join(outDir, MANIFEST_NAME));
    let result = recoverAuditTrail({ dir: outDir, now: NOW });
    expect(result.verdict).toBe('FAIL');
    expect(result.checks.manifest).toBe(false);
    fs.writeFileSync(
      path.join(outDir, MANIFEST_NAME),
      JSON.stringify({ kind: 'wrong' })
    );
    result = recoverAuditTrail({ dir: outDir, now: NOW });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toMatch(/kind/);
  });

  it('fails when storage is not immutable or retention expired', async () => {
    const { outDir } = await makeExport();
    const manifestPath = path.join(outDir, MANIFEST_NAME);
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const expired = {
      ...manifest,
      storage: { ...manifest.storage, retainUntil: '2025-01-01T00:00:00Z' },
    };
    let result = recoverAuditTrail({
      dir: outDir,
      manifest: expired,
      now: NOW,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.checks.storage).toBe(false);
    const notImmutable = {
      ...manifest,
      storage: {
        ...manifest.storage,
        immutable: false,
        objectLockMode: 'NONE',
      },
    };
    result = recoverAuditTrail({
      dir: outDir,
      manifest: notImmutable,
      now: NOW,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toMatch(/objectLockMode|immutable/);
  });

  it('fails early on bad now or missing dir', async () => {
    const { outDir } = await makeExport();
    expect(recoverAuditTrail({ dir: outDir, now: 'bad' }).verdict).toBe('FAIL');
    expect(recoverAuditTrail({ dir: null, now: NOW }).verdict).toBe('FAIL');
  });
});

describe('CLI', () => {
  function runCli(cli, args) {
    return execFileSync(process.execPath, [cli, ...args], {
      cwd: ROOT,
      encoding: 'utf8',
    });
  }

  function runCliStatus(cli, args) {
    try {
      const stdout = runCli(cli, args);
      return { status: 0, stdout };
    } catch (error) {
      return {
        status: error.status,
        stdout: String(error.stdout || ''),
        stderr: String(error.stderr || ''),
      };
    }
  }

  it('exports, uploads nothing, recovers, and writes reports', () => {
    const dir = tmpDir();
    const evidence = writeEvidence(dir);
    const outDir = path.join(dir, 'export');
    const reportPath = path.join(dir, 'report.json');
    const exportResult = runCliStatus(EXPORT_CLI, [
      '--evidence',
      evidence,
      '--out-dir',
      outDir,
      '--out',
      reportPath,
      '--now',
      NOW_ISO,
      '--bucket',
      STORAGE.bucket,
      '--prefix',
      STORAGE.prefix,
      '--object-lock-mode',
      STORAGE.objectLockMode,
      '--retain-until',
      STORAGE.retainUntil,
    ]);
    expect(exportResult.status).toBe(0);
    expect(exportResult.stdout).toMatch(/Audit trail export OK/);
    expect(JSON.parse(fs.readFileSync(reportPath, 'utf8')).kind).toBe(
      REPORT_KIND
    );

    const recoveryReport = path.join(dir, 'recovery.json');
    const recoveryResult = runCliStatus(RECOVERY_CLI, [
      '--dir',
      outDir,
      '--restore-dir',
      path.join(dir, 'restore'),
      '--now',
      NOW_ISO,
      '--out',
      recoveryReport,
    ]);
    expect(recoveryResult.status).toBe(0);
    expect(recoveryResult.stdout).toMatch(/Audit trail recovery PASS/);
    const report = JSON.parse(fs.readFileSync(recoveryReport, 'utf8'));
    expect(report.kind).toBe(RECOVERY_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.restore.verified).toBe(true);
  });

  it('exits 1 on recovery failure and 2 on bad export arguments', () => {
    const dir = tmpDir();
    const evidence = writeEvidence(dir);
    const outDir = path.join(dir, 'export');
    runCli(EXPORT_CLI, [
      '--evidence',
      evidence,
      '--out-dir',
      outDir,
      '--out',
      path.join(dir, 'report.json'),
      '--now',
      NOW_ISO,
    ]);
    fs.writeFileSync(path.join(outDir, 'git-history.json'), 'tampered');
    const failed = runCliStatus(RECOVERY_CLI, [
      '--dir',
      outDir,
      '--out',
      path.join(dir, 'recovery.json'),
      '--now',
      NOW_ISO,
    ]);
    expect(failed.status).toBe(1);

    const badNow = runCliStatus(EXPORT_CLI, ['--now', 'bad']);
    expect(badNow.status).toBe(2);
    const badEvidence = runCliStatus(EXPORT_CLI, [
      '--evidence',
      path.join(dir, 'missing.json'),
    ]);
    expect(badEvidence.status).toBe(1);
    const badStorage = runCliStatus(EXPORT_CLI, [
      '--evidence',
      evidence,
      '--now',
      NOW_ISO,
      '--bucket',
      STORAGE.bucket,
      '--prefix',
      'p',
      '--object-lock-mode',
      'NONE',
      '--retain-until',
      STORAGE.retainUntil,
    ]);
    expect(badStorage.status).toBe(2);
  });
});

describe('workflow wiring', () => {
  it('runs a daily polling schedule and manual dispatch', () => {
    expect(WORKFLOW.on.schedule[0].cron).toBe('0 3 * * *');
    expect(WORKFLOW.on.workflow_dispatch).toBeTruthy();
    expect(WORKFLOW_TEXT).toMatch(/polling REST/);
    expect(WORKFLOW_TEXT).toMatch(/Enterprise/);
  });

  it('gates the export, consumes the retention bucket, and never creates it', () => {
    const job = WORKFLOW.jobs['audit-trail-export'];
    expect(job.if).toBe("vars.AUDIT_TRAIL_ENABLED == 'true'");
    expect(job.permissions).toMatchObject({
      contents: 'read',
      actions: 'read',
      'id-token': 'write',
    });
    expect(WORKFLOW_TEXT).toMatch(/AUDIT_TRAIL_BUCKET/);
    expect(WORKFLOW_TEXT).toMatch(/put-object|--upload/);
    expect(WORKFLOW_TEXT).not.toMatch(/create-bucket/);
    expect(WORKFLOW_TEXT).not.toMatch(/--bucket\s+"[^$]/);
  });

  it('uses SHA-256 manifest, object lock, artifacts, and recovery job', () => {
    const exportJob = WORKFLOW.jobs['audit-trail-export'];
    const recoveryJob = WORKFLOW.jobs['audit-trail-recovery'];
    expect(
      exportJob.steps.some((s) =>
        String(s.run || '').includes('audit-trail-export.mjs')
      )
    ).toBe(true);
    expect(
      exportJob.steps.some((s) =>
        String(s.run || '').includes('--object-lock-mode')
      )
    ).toBe(true);
    expect(
      exportJob.steps.some((s) =>
        s.uses?.startsWith('actions/upload-artifact@')
      )
    ).toBe(true);
    expect(
      exportJob.steps.some((s) =>
        s.uses?.startsWith('aws-actions/configure-aws-credentials@')
      )
    ).toBe(true);
    expect(recoveryJob.needs).toBe('audit-trail-export');
    expect(
      recoveryJob.steps.some((s) =>
        s.uses?.startsWith('actions/download-artifact@')
      )
    ).toBe(true);
    const recoveryStep = recoveryJob.steps.find((s) =>
      String(s.run || '').includes('audit-trail-recovery.mjs')
    );
    expect(recoveryStep.run).toMatch(/--dir/);
    expect(recoveryStep.run).toMatch(/--restore-dir/);
    expect(WORKFLOW_TEXT).toContain(
      'evidence-audit-trail-${{ github.run_id }}'
    );
    expect(WORKFLOW_TEXT).toContain(
      'evidence-audit-trail-recovery-${{ github.run_id }}'
    );
  });
});

describe('documentation and docs traceability', () => {
  it('marks the change as existing in the pipeline box', () => {
    const pipeline = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
      'utf8'
    );
    expect(pipeline).toMatch(
      /cd-stage11-audit-trail-export \[BLOCKING\] \(exists\)/
    );
  });
});
