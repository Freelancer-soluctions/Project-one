import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import { archiveEvidence, sha256File } from './stage9-evidence-archive.mjs';

const CLI = fileURLToPath(
  new URL('./stage9-evidence-archive.mjs', import.meta.url)
);
const deploy = parse(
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

function setupSource({
  files = {},
  listed = null,
  manifestOverrides = {},
} = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stage9-archive-'));
  createdDirs.push(root);
  const inputDir = path.join(root, 'input');
  fs.mkdirSync(inputDir, { recursive: true });
  const allFiles = {
    'readiness.json': '{"verdict":"PASS"}\n',
    'docs/signoff.json': '{"approvedBy":"qa"}\n',
    'evidence-performance-load-test-evidence.json': '{"summary":"stage8"}\n',
    ...files,
  };
  const manifestList = listed ?? ['readiness.json', 'docs/signoff.json'];
  const manifestFiles = [];
  for (const [rel, content] of Object.entries(allFiles)) {
    const target = path.join(inputDir, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
    if (manifestList.includes(rel)) {
      manifestFiles.push({ path: rel, sha256: sha256File(target) });
    }
  }
  const manifestPath = path.join(inputDir, 'evidence-manifest.json');
  const manifest = {
    version: 1,
    kind: 'stage7-evidence-manifest',
    commitSha: 'abc123def',
    imageDigest: 'sha256:deadbeef',
    runId: '12345',
    environment: 'staging',
    date: '2026-12-15T11:00:00.000Z',
    files: manifestFiles,
    ...manifestOverrides,
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  return {
    root,
    inputDir,
    outDir: path.join(root, 'out'),
    manifestPath,
    manifest,
  };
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

describe('stage9 evidence archive: verification and copy', () => {
  it('copies evidence + manifest + Stage 8 summaries and verifies SHA-256', () => {
    const source = setupSource();
    const result = archiveEvidence({
      manifestPath: source.manifestPath,
      inputDirs: [source.inputDir],
      outDir: source.outDir,
      now: new Date('2026-12-18T10:00:00.000Z'),
    });
    expect(result.verdict).toBe('PASS');
    expect(result.errors).toEqual([]);
    expect(result.record.kind).toBe('stage9-evidence-archive');
    expect(result.record.verifiedFiles).toHaveLength(2);
    expect(result.record.verifiedFiles.every((file) => file.ok)).toBe(true);
    expect(result.record.additionalFiles.map((file) => file.path)).toContain(
      'evidence-performance-load-test-evidence.json'
    );
    expect(
      result.record.additionalFiles.map((file) => file.path)
    ).not.toContain('evidence-manifest.json');
    expect(result.record.sourceManifest.sha256).toBe(
      sha256File(source.manifestPath)
    );
    expect(result.record.commitSha).toBe('abc123def');
    expect(result.record.imageDigest).toBe('sha256:deadbeef');

    // Copia durable: archivos verificados + manifiesto + archive-manifest.
    const readinessCopy = path.join(source.outDir, 'readiness.json');
    expect(fs.existsSync(readinessCopy)).toBe(true);
    expect(sha256File(readinessCopy)).toBe(
      sha256File(path.join(source.inputDir, 'readiness.json'))
    );
    expect(fs.existsSync(path.join(source.outDir, 'docs/signoff.json'))).toBe(
      true
    );
    expect(
      fs.existsSync(
        path.join(source.outDir, 'evidence-performance-load-test-evidence.json')
      )
    ).toBe(true);
    expect(
      fs.existsSync(path.join(source.outDir, 'evidence-manifest.json'))
    ).toBe(true);

    const archiveRecord = JSON.parse(
      fs.readFileSync(path.join(source.outDir, 'archive-manifest.json'), 'utf8')
    );
    expect(archiveRecord.verdict).toBe('PASS');
    expect(archiveRecord.verifiedFiles).toHaveLength(2);
  });

  it('fails closed when a copied file SHA-256 does not match the manifest', () => {
    const source = setupSource();
    fs.writeFileSync(
      path.join(source.inputDir, 'readiness.json'),
      '{"verdict":"TAMPERED"}\n'
    );
    const result = archiveEvidence({
      manifestPath: source.manifestPath,
      inputDirs: [source.inputDir],
      outDir: source.outDir,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('SHA-256 mismatch');
    expect(result.errors.join(' ')).toContain('readiness.json');
    expect(fs.existsSync(path.join(source.outDir, 'readiness.json'))).toBe(
      false
    );
    const archiveRecord = JSON.parse(
      fs.readFileSync(path.join(source.outDir, 'archive-manifest.json'), 'utf8')
    );
    expect(archiveRecord.verdict).toBe('FAIL');
  });

  it('fails when a file listed in the manifest is missing', () => {
    const source = setupSource();
    fs.rmSync(path.join(source.inputDir, 'docs/signoff.json'));
    const result = archiveEvidence({
      manifestPath: source.manifestPath,
      inputDirs: [source.inputDir],
      outDir: source.outDir,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain(
      'archivo de evidencia ausente: docs/signoff.json'
    );
  });

  it('fails closed when the manifest is missing, invalid or has the wrong kind', () => {
    const source = setupSource();
    const missing = archiveEvidence({
      manifestPath: path.join(source.root, 'absent-manifest.json'),
      inputDirs: [source.inputDir],
      outDir: source.outDir,
    });
    expect(missing.verdict).toBe('FAIL');
    expect(missing.errors.join(' ')).toContain('manifiesto ausente');

    const wrongKind = setupSource({
      manifestOverrides: { kind: 'other-kind' },
    });
    const kindResult = archiveEvidence({
      manifestPath: wrongKind.manifestPath,
      inputDirs: [wrongKind.inputDir],
      outDir: wrongKind.outDir,
    });
    expect(kindResult.verdict).toBe('FAIL');
    expect(kindResult.errors.join(' ')).toContain('kind inesperado');
  });

  it('rejects unsafe manifest paths (path traversal)', () => {
    const source = setupSource({
      manifestOverrides: {
        files: [{ path: '../evil.txt', sha256: 'a'.repeat(64) }],
      },
    });
    const result = archiveEvidence({
      manifestPath: source.manifestPath,
      inputDirs: [source.inputDir],
      outDir: source.outDir,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('ruta inválida');
  });

  it('fails on conflicting duplicate files across input directories', () => {
    const source = setupSource();
    const secondDir = path.join(source.root, 'input-2');
    fs.mkdirSync(path.join(secondDir, 'docs'), { recursive: true });
    fs.writeFileSync(
      path.join(secondDir, 'docs/signoff.json'),
      '{"approvedBy":"other"}\n'
    );
    const result = archiveEvidence({
      manifestPath: source.manifestPath,
      inputDirs: [source.inputDir, secondDir],
      outDir: source.outDir,
    });
    expect(result.verdict).toBe('FAIL');
    expect(result.errors.join(' ')).toContain('duplicado');
  });
});

describe('stage9 evidence archive CLI', () => {
  it('exits 0 and writes archive-manifest.json for valid evidence', () => {
    const source = setupSource();
    const result = runCli([
      '--manifest',
      source.manifestPath,
      '--input',
      source.inputDir,
      '--out',
      source.outDir,
    ]);
    expect(result.code).toBe(0);
    const archiveRecord = JSON.parse(
      fs.readFileSync(path.join(source.outDir, 'archive-manifest.json'), 'utf8')
    );
    expect(archiveRecord.verdict).toBe('PASS');
  });

  it('exits 1 on hash mismatch (fail-closed)', () => {
    const source = setupSource();
    fs.writeFileSync(
      path.join(source.inputDir, 'readiness.json'),
      '{"verdict":"TAMPERED"}\n'
    );
    const result = runCli([
      '--manifest',
      source.manifestPath,
      '--input',
      source.inputDir,
      '--out',
      source.outDir,
    ]);
    expect(result.code).toBe(1);
    const archiveRecord = JSON.parse(
      fs.readFileSync(path.join(source.outDir, 'archive-manifest.json'), 'utf8')
    );
    expect(archiveRecord.verdict).toBe('FAIL');
  });
});

describe('stage9 evidence archive workflow wiring', () => {
  const job = deploy.jobs['cd-stage9-evidence-archive'];

  it('defines the archive job after Stage 7/8 evidence and runs even on failures', () => {
    expect(job).toBeTruthy();
    expect(job.if).toBe('always()');
    expect(job.needs).toEqual([
      'governance-acceptance-record',
      'governance-release-readiness-report',
      'stage8-complete',
    ]);
    expect(job.permissions).toMatchObject({
      contents: 'read',
      actions: 'read',
    });
  });

  it('downloads Stage 7 evidence + manifest + Stage 8 summaries and runs the script', () => {
    const text = JSON.stringify(job);
    expect(text).toContain('acceptance-record-${{ github.run_id }}');
    expect(text).toContain('evidence-release-readiness-${{ github.run_id }}');
    expect(text).toContain('evidence-performance-*-${{ github.run_id }}');
    expect(text).toContain('scripts/ci/stage9-evidence-archive.mjs');
    expect(text).toContain('--manifest');
    expect(text).toContain('--input');
    expect(text).toContain('--out');
  });

  it('uploads the archive artifact with explicit 90-day retention (always)', () => {
    const upload = job.steps.find((step) =>
      String(step.with?.name ?? '').includes(
        'evidence-stage9-compliance-archive-'
      )
    );
    expect(upload).toBeTruthy();
    expect(upload.if).toBe('always()');
    expect(upload.with['retention-days']).toBe(90);
    expect(upload.with.path).toBe('stage9-archive');
    expect(String(upload.uses)).toMatch(/@[0-9a-f]{40}/);
  });

  it('registers the archive in stage9-governance and orders acceptance verification after it', () => {
    expect(deploy.jobs['stage9-governance'].needs).toEqual([
      'cd-stage9-evidence-archive',
      'cd-stage9-governance-gate',
    ]);
    expect(deploy.jobs['cd-stage9-acceptance-verification'].needs).toContain(
      'cd-stage9-evidence-archive'
    );
    expect(deploy.jobs['deploy-production'].needs).toContain('stage9-complete');
  });
});
