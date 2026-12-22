import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  EDITABLE_FIELDS,
  RECORD_KIND,
  REPORT_KIND,
  REQUIRED_ASSETS,
  buildAttachArgs,
  buildDraftCreateArgs,
  buildPublishArgs,
  buildVerifyArgs,
  buildVerifyAssetArgs,
  evaluateAssetMutation,
  evaluateMetadataEdit,
  evaluateSmokeGate,
  evaluateVerifyResults,
  isEditableField,
  runRelease,
  sha256File,
  validateAssetSpecs,
  validateTag,
} from './stage10-immutable-release.mjs';

const CLI = fileURLToPath(
  new URL('./stage10-immutable-release.mjs', import.meta.url)
);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const deploy = parse(
  fs.readFileSync(path.join(ROOT, '.github/workflows/deploy.yml'), 'utf8')
);
const releaseConfigText = fs.readFileSync(
  path.join(ROOT, 'release.config.mjs'),
  'utf8'
);
const NOW = new Date('2026-12-19T12:00:00Z');
const TAG = 'v1.2.3';
const COMMIT = 'abc123def456';
const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempDir(files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'immutable-release-'));
  createdDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

function validAssets(dir = '/tmp/assets') {
  return [
    {
      kind: 'release-notes',
      name: 'release-notes.md',
      path: path.join(dir, 'release-notes.md'),
      sha256: SHA_A,
      size: 10,
    },
    {
      kind: 'sbom',
      name: 'sbom.cdx.json',
      path: path.join(dir, 'sbom.cdx.json'),
      sha256: SHA_B,
      size: 20,
    },
    {
      kind: 'manifest',
      name: 'evidence-manifest.json',
      path: path.join(dir, 'evidence-manifest.json'),
      sha256: SHA_A,
      size: 30,
    },
  ];
}

function validInput(overrides = {}) {
  return {
    repo: 'owner/repo',
    tag: TAG,
    commit: COMMIT,
    title: 'Release v1.2.3',
    notesFile: '/tmp/assets/release-notes.md',
    assets: validAssets(),
    smokeResult: 'success',
    now: NOW,
    ...overrides,
  };
}

function fakeRunner({ failAt = null } = {}) {
  const calls = [];
  const runner = (args) => {
    calls.push(args);
    const label = `${args[1] ?? ''} ${args[0] ?? ''}`;
    if (failAt && failAt(args, calls.length)) {
      return { ok: false, stdout: '', error: `failed ${label}` };
    }
    return { ok: true, stdout: 'ok', error: null };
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
        STAGE10_COMMIT_SHA: '',
        STAGE10_RELEASE_TAG: '',
        STAGE10_SMOKE_RESULT: '',
        STAGE10_PRODUCTION_SMOKE_RESULT: '',
        STAGE10_RELEASE_NOTES: '',
        STAGE10_RELEASE_SBOM: '',
        STAGE10_RELEASE_MANIFEST: '',
        STAGE10_BURNED_TAGS: '',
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

describe('gate de smoke (task 1.1, D1)', () => {
  it('allows a release only after smoke PASS', () => {
    expect(evaluateSmokeGate({ smokeResult: 'success' })).toMatchObject({
      allowed: true,
      verdict: 'PASS',
    });
    expect(evaluateSmokeGate({ smokeResult: 'PASS' }).allowed).toBe(true);
  });

  it('blocks the release on smoke failure, cancellation or missing result', () => {
    for (const value of ['failure', 'cancelled', 'skipped', '']) {
      const gate = evaluateSmokeGate({ smokeResult: value });
      expect(gate.allowed).toBe(false);
      expect(gate.verdict).toBe('FAIL');
      expect(gate.reason).toContain('no se publica');
    }
  });
});

describe('reglas de tag y assets (tasks 1.2-1.4, D2, D5, D6)', () => {
  it('requires release notes, SBOM and manifest as mandatory assets', () => {
    expect(REQUIRED_ASSETS).toEqual(['release-notes', 'sbom', 'manifest']);
    expect(validateAssetSpecs({ assets: validAssets() })).toEqual({
      ok: true,
      errors: [],
    });
    const errors = validateAssetSpecs({ assets: validAssets().slice(0, 2) });
    expect(errors.ok).toBe(false);
    expect(errors.errors.join(' ')).toContain('manifest');
  });

  it('rejects duplicate asset kinds and names', () => {
    const duplicated = [...validAssets(), validAssets()[0]];
    const result = validateAssetSpecs({ assets: duplicated });
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('duplicado');
  });

  it('validates the vX.Y.Z tag and rejects burned tags (D6)', () => {
    expect(validateTag({ tag: TAG }).ok).toBe(true);
    expect(validateTag({ tag: 'latest' }).ok).toBe(false);
    const burned = validateTag({ tag: TAG, burnedTags: [TAG] });
    expect(burned.ok).toBe(false);
    expect(burned.errors.join(' ')).toContain('tag quemado');
  });

  it('allows editing title and notes but not published assets (D5)', () => {
    expect(EDITABLE_FIELDS).toEqual(['title', 'notes', 'body']);
    expect(isEditableField('title')).toBe(true);
    expect(isEditableField('notes')).toBe(true);
    expect(isEditableField('sbom')).toBe(false);
    expect(
      evaluateMetadataEdit({ field: 'title', published: true }).allowed
    ).toBe(true);
    const assetEdit = evaluateMetadataEdit({
      field: 'assets',
      published: true,
    });
    expect(assetEdit.allowed).toBe(false);
    expect(assetEdit.errors.join(' ')).toContain('nueva version requerida');
  });

  it('rejects correcting a published asset with a different hash', () => {
    const result = evaluateAssetMutation({
      published: true,
      existingAssets: [{ name: 'sbom.cdx.json', sha256: SHA_A }],
      newAssets: validAssets(),
    });
    expect(result.allowed).toBe(false);
    expect(result.errors.join(' ')).toContain('no se corrige');
  });

  it('allows identical assets and mutations while the release is a draft', () => {
    const same = evaluateAssetMutation({
      published: true,
      existingAssets: [{ name: 'sbom.cdx.json', sha256: SHA_B }],
      newAssets: validAssets(),
    });
    expect(same.allowed).toBe(true);
    expect(same.noop).toEqual(['sbom.cdx.json']);
    expect(
      evaluateAssetMutation({
        published: false,
        existingAssets: [{ name: 'sbom.cdx.json', sha256: SHA_A }],
        newAssets: validAssets(),
      }).allowed
    ).toBe(true);
  });

  it('builds the gh release create/upload/publish/verify commands', () => {
    expect(
      buildDraftCreateArgs({
        tag: TAG,
        title: 'Release v1.2.3',
        notesFile: '/tmp/notes.md',
        repo: 'owner/repo',
      })
    ).toEqual([
      'release',
      'create',
      TAG,
      '--draft',
      '--title',
      'Release v1.2.3',
      '--notes-file',
      '/tmp/notes.md',
      '--repo',
      'owner/repo',
    ]);
    expect(
      buildAttachArgs({
        tag: TAG,
        assetPath: '/tmp/sbom.cdx.json',
        repo: 'owner/repo',
      })
    ).toEqual([
      'release',
      'upload',
      TAG,
      '/tmp/sbom.cdx.json',
      '--repo',
      'owner/repo',
    ]);
    expect(buildPublishArgs({ tag: TAG, repo: 'owner/repo' })).toEqual([
      'release',
      'edit',
      TAG,
      '--draft=false',
      '--repo',
      'owner/repo',
    ]);
    expect(buildVerifyArgs({ tag: TAG, repo: 'owner/repo' })).toEqual([
      'release',
      'verify',
      TAG,
      '--repo',
      'owner/repo',
    ]);
    expect(
      buildVerifyAssetArgs({
        tag: TAG,
        assetName: 'sbom.cdx.json',
        repo: 'owner/repo',
      })
    ).toEqual([
      'release',
      'verify-asset',
      TAG,
      'sbom.cdx.json',
      '--repo',
      'owner/repo',
    ]);
  });
});

describe('evaluateVerifyResults (task 1.5, 2.2)', () => {
  it('passes when verify and every verify-asset pass', () => {
    const result = evaluateVerifyResults({
      verify: { ok: true, error: null },
      verifyAsset: [
        { asset: 'sbom.cdx.json', ok: true, error: null },
        { asset: 'evidence-manifest.json', ok: true, error: null },
      ],
    });
    expect(result.verified).toBe(true);
    expect(result.result).toBe('verified');
    expect(result.verdict).toBe('PASS');
  });

  it('fails when gh release verify fails', () => {
    const result = evaluateVerifyResults({
      verify: { ok: false, error: 'unverified' },
      verifyAsset: [{ asset: 'sbom.cdx.json', ok: true, error: null }],
    });
    expect(result.verified).toBe(false);
    expect(result.result).toBe('not-verified');
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('gh release verify fallo');
  });

  it('fails when gh release verify-asset fails', () => {
    const result = evaluateVerifyResults({
      verify: { ok: true, error: null },
      verifyAsset: [{ asset: 'sbom.cdx.json', ok: false, error: 'bad asset' }],
    });
    expect(result.verified).toBe(false);
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('verify-asset fallo');
  });
});

describe('runRelease (tasks 1.2-1.5, 2.1, 2.2)', () => {
  it('smoke PASS -> creates draft, attaches assets, publishes, verifies (task 2.1)', () => {
    const { runner, calls } = fakeRunner();
    const report = runRelease(validInput({ runner }));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.publish).toEqual({
      draftCreated: true,
      assetsAttached: true,
      published: true,
    });
    expect(report.record.kind).toBe(RECORD_KIND);
    expect(report.record.verified).toBe(true);
    expect(report.record.result).toBe('verified');
    expect(report.record.assets).toEqual([
      'release-notes.md',
      'sbom.cdx.json',
      'evidence-manifest.json',
    ]);
    expect(calls[0].slice(0, 3)).toEqual(['release', 'create', TAG]);
    expect(calls[0]).toContain('--draft');
    expect(calls.filter((args) => args[1] === 'upload')).toHaveLength(3);
    expect(calls.find((args) => args[1] === 'edit')).toContain('--draft=false');
    expect(calls.find((args) => args[1] === 'verify')).toBeTruthy();
    expect(calls.filter((args) => args[1] === 'verify-asset')).toHaveLength(3);
    expect(report.steps.map((step) => step.name)).toEqual([
      'create-draft',
      'attach-asset',
      'attach-asset',
      'attach-asset',
      'publish',
      'verify',
      'verify-asset',
      'verify-asset',
      'verify-asset',
    ]);
  });

  it('smoke FAIL -> release is not created or published (task 2.2)', () => {
    const { runner, calls } = fakeRunner();
    const report = runRelease(validInput({ smokeResult: 'failure', runner }));
    expect(report.verdict).toBe('FAIL');
    expect(report.publish).toEqual({
      draftCreated: false,
      assetsAttached: false,
      published: false,
    });
    expect(report.errors.join(' ')).toContain('smoke no PASS');
    expect(calls).toEqual([]);
    expect(report.record.result).toBe('not-published');
  });

  it('verify failure marks the release as not verified (task 1.5)', () => {
    const { runner } = fakeRunner({
      failAt: (args) => args[1] === 'verify' && args[0] === 'release',
    });
    const report = runRelease(validInput({ runner }));
    expect(report.verdict).toBe('FAIL');
    expect(report.record.verified).toBe(false);
    expect(report.record.result).toBe('not-verified');
    expect(report.errors.join(' ')).toContain('gh release verify fallo');
  });

  it('verify-asset failure marks the release as not verified (task 2.2)', () => {
    const { runner } = fakeRunner({
      failAt: (args) => args[1] === 'verify-asset',
    });
    const report = runRelease(validInput({ runner }));
    expect(report.verdict).toBe('FAIL');
    expect(report.record.verified).toBe(false);
    expect(report.errors.join(' ')).toContain('verify-asset fallo');
  });

  it('publish failure stops before verify and leaves the release unpublished', () => {
    const { runner, calls } = fakeRunner({
      failAt: (args) => args[1] === 'edit',
    });
    const report = runRelease(validInput({ runner }));
    expect(report.verdict).toBe('FAIL');
    expect(report.publish.published).toBe(false);
    expect(report.record.result).toBe('not-published');
    expect(calls.some((args) => args[1] === 'verify')).toBe(false);
  });

  it('dry-run plans the full command sequence without executing it', () => {
    const { runner, calls } = fakeRunner();
    const report = runRelease(validInput({ dryRun: true, runner }));
    expect(report.verdict).toBe('PASS');
    expect(calls).toEqual([]);
    expect(report.steps).toHaveLength(9);
    expect(report.steps[0].command.args).toContain('--draft');
    expect(report.record.result).toBe('planned');
  });

  it('rejects a burned tag before running any gh command (D6)', () => {
    const { runner, calls } = fakeRunner();
    const report = runRelease(validInput({ burnedTags: [TAG], runner }));
    expect(report.verdict).toBe('FAIL');
    expect(report.errors.join(' ')).toContain('tag quemado');
    expect(calls).toEqual([]);
  });
});

describe('CLI (tasks 1.2-1.5, 2.1, 2.2)', () => {
  function argsFor(dir, extra = []) {
    return [
      '--repo',
      'owner/repo',
      '--tag',
      TAG,
      '--commit',
      COMMIT,
      '--smoke-result',
      'success',
      '--notes',
      path.join(dir, 'release-notes.md'),
      '--sbom',
      path.join(dir, 'sbom.cdx.json'),
      '--manifest',
      path.join(dir, 'evidence-manifest.json'),
      '--out',
      path.join(dir, 'immutable-release.json'),
      '--record-out',
      path.join(dir, 'release-verify-record.json'),
      '--dry-run',
      '--now',
      NOW.toISOString(),
      ...extra,
    ];
  }

  function seedDir() {
    return tempDir({
      'release-notes.md': '## v1.2.3\n- change\n',
      'sbom.cdx.json': '{"bomFormat":"CycloneDX"}',
      'evidence-manifest.json': '{"files":[]}',
    });
  }

  it('dry-run success exits 0 and writes report plus record', () => {
    const dir = seedDir();
    const result = runCli(argsFor(dir));
    expect(result.code).toBe(0);
    const report = JSON.parse(
      fs.readFileSync(path.join(dir, 'immutable-release.json'), 'utf8')
    );
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.record.tag).toBe(TAG);
    expect(report.record.result).toBe('planned');
    const record = JSON.parse(
      fs.readFileSync(path.join(dir, 'release-verify-record.json'), 'utf8')
    );
    expect(record.kind).toBe(RECORD_KIND);
    expect(record.assets).toEqual([
      'release-notes.md',
      'sbom.cdx.json',
      'evidence-manifest.json',
    ]);
  });

  it('smoke failure exits 1 and does not publish', () => {
    const dir = seedDir();
    const result = runCli(
      argsFor(dir, ['--smoke-result', 'failure']).map((item, index, list) =>
        // replace the smoke value used in argsFor
        list[index - 1] === '--smoke-result' ? 'failure' : item
      )
    );
    expect(result.code).toBe(1);
    const report = JSON.parse(
      fs.readFileSync(path.join(dir, 'immutable-release.json'), 'utf8')
    );
    expect(report.verdict).toBe('FAIL');
    expect(report.publish.published).toBe(false);
  });

  it('fails closed when an asset file is missing', () => {
    const dir = tempDir({ 'release-notes.md': 'notes' });
    const result = runCli(argsFor(dir));
    expect(result.code).toBe(1);
    const report = JSON.parse(
      fs.readFileSync(path.join(dir, 'immutable-release.json'), 'utf8')
    );
    expect(report.verdict).toBe('FAIL');
    expect(report.errors.join(' ')).toContain('asset obligatorio ausente');
  });

  it('hashes asset files in the report', () => {
    const dir = seedDir();
    runCli(argsFor(dir));
    const report = JSON.parse(
      fs.readFileSync(path.join(dir, 'immutable-release.json'), 'utf8')
    );
    const sbom = report.assets.find((asset) => asset.kind === 'sbom');
    expect(sbom.sha256).toBe(sha256File(path.join(dir, 'sbom.cdx.json')));
    expect(sbom.size).toBeGreaterThan(0);
  });
});

describe('wiring en Stage 5 y deploy.yml (tasks 1.1, 1.6, 1.7)', () => {
  it('configures @semantic-release/github with draftRelease: true (task 1.6)', () => {
    expect(releaseConfigText).toMatch(
      /@semantic-release\/github['"],\s*\{\s*draftRelease:\s*true/
    );
  });

  it('defines the real job gated by smoke PASS via testing-production-smoke (task 1.1)', () => {
    const job = deploy.jobs['cd-stage10-immutable-release'];
    expect(job).toBeTruthy();
    expect(job.needs).toContain('testing-production-smoke');
    expect(job.if).toContain(
      "needs.testing-production-smoke.result == 'success'"
    );
    expect(job.permissions).toMatchObject({ contents: 'write' });
    const scriptStep = job.steps.find(
      (step) =>
        typeof step.run === 'string' &&
        step.run.includes('scripts/ci/stage10-immutable-release.mjs')
    );
    expect(scriptStep).toBeTruthy();
    const upload = job.steps.find((step) =>
      String(step.uses ?? '').startsWith('actions/upload-artifact@')
    );
    expect(upload?.with?.name).toBe(
      'evidence-stage10-immutable-release-${{ github.run_id }}'
    );
    expect(upload?.with?.['retention-days']).toBe(90);
    // Reemplaza el placeholder por el job real.
    expect(String(job.name)).not.toContain('placeholder');
  });

  it('declares membership in stage10-deploy-governance (task 1.7)', () => {
    const aggregator = deploy.jobs['stage10-deploy-governance'];
    expect(aggregator.needs).toContain('cd-stage10-immutable-release');
  });
});
