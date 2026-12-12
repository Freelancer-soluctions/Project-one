// scripts/ci/transfer-package-manifest.test.mjs
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildTransferManifest,
  detectTrivyVersion,
  hashFile,
  isDigest,
} from './transfer-package-manifest.mjs';

const A = `sha256:${'a'.repeat(64)}`;
const B = `sha256:${'b'.repeat(64)}`;
const C = `sha256:${'c'.repeat(64)}`;

const dirs = [];
function tempFile(name, content) {
  const dir = mkdtempSync(join(tmpdir(), 'transfer-manifest-'));
  dirs.push(dir);
  const file = join(dir, name);
  writeFileSync(file, content, 'utf8');
  return file;
}

afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

describe('transfer-package-manifest', () => {
  const base = {
    indexDigest: A,
    platformDigest: B,
    tarConfigDigest: C,
    commitSha: 'deadbeef',
    timestamp: '2026-12-07T00:00:00.000Z',
    image: 'ghcr.io/org/repo',
    event: 'push',
    trivyVersion: '0.70.0',
    syftVersion: 'embedded-in-buildx',
  };

  it('builds a complete push manifest', () => {
    const { manifest, errors } = buildTransferManifest(base);

    expect(errors).toEqual([]);
    expect(manifest).toMatchObject({
      schemaVersion: 1,
      partial: false,
      indexDigest: A,
      platformDigest: B,
      tarConfigDigest: C,
      platform: 'linux/amd64',
      event: 'push',
      commitSha: 'deadbeef',
      timestamp: '2026-12-07T00:00:00.000Z',
      tools: { trivy: '0.70.0', syft: 'embedded-in-buildx' },
      candidateTag: 'candidate-sha-deadbee',
    });
    expect(manifest.sbom).toBeNull();
    expect(manifest.scanReport).toBeNull();
  });

  it('accepts an explicit candidateTag', () => {
    const { manifest, errors } = buildTransferManifest({
      ...base,
      candidateTag: 'candidate-sha-manual',
    });

    expect(errors).toEqual([]);
    expect(manifest.candidateTag).toBe('candidate-sha-manual');
  });

  it('hashes the SBOM and scan report', () => {
    const sbom = tempFile('sbom.cdx.json', '{"components":[]}');
    const report = tempFile('trivy-vuln.json', '{"scanner":{}}');

    const { manifest, errors } = buildTransferManifest({
      ...base,
      sbomPath: sbom,
      scanReportPath: report,
    });

    expect(errors).toEqual([]);
    expect(manifest.sbom).toEqual({
      file: 'sbom.cdx.json',
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(manifest.scanReport).toEqual({
      file: 'trivy-vuln.json',
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
  });

  it('accepts a partial manifest on pull_request', () => {
    const { manifest, errors } = buildTransferManifest({
      ...base,
      indexDigest: null,
      platformDigest: null,
      event: 'pull_request',
    });

    expect(errors).toEqual([]);
    expect(manifest.partial).toBe(true);
    expect(manifest.indexDigest).toBeNull();
    expect(manifest.platformDigest).toBeNull();
  });

  it('rejects a partial manifest outside pull_request', () => {
    const { errors } = buildTransferManifest({
      ...base,
      indexDigest: null,
      event: 'push',
    });

    expect(errors.join('\n')).toMatch(
      /indexDigest y platformDigest son obligatorios/
    );
  });

  it('rejects malformed digests', () => {
    const { errors } = buildTransferManifest({
      ...base,
      indexDigest: 'sha256:nothex',
      platformDigest: 'md5:abc',
      tarConfigDigest: '',
    });

    expect(errors).toHaveLength(3);
  });

  it('requires tarConfigDigest and commitSha', () => {
    const { errors } = buildTransferManifest({
      indexDigest: A,
      platformDigest: B,
      event: 'push',
    });

    expect(errors.join('\n')).toMatch(/tarConfigDigest es obligatorio/);
    expect(errors.join('\n')).toMatch(/commitSha es obligatorio/);
  });

  it('isDigest only accepts sha256 hex digests', () => {
    expect(isDigest(A)).toBe(true);
    expect(isDigest('sha256:ABC')).toBe(false);
    expect(isDigest(null)).toBe(false);
  });

  it('detects the Trivy version from the CycloneDX SBOM', () => {
    const sbom = tempFile(
      'sbom.cdx.json',
      JSON.stringify({
        metadata: {
          tools: { components: [{ name: 'trivy', version: '0.70.0' }] },
        },
      })
    );
    expect(detectTrivyVersion(sbom)).toBe('0.70.0');
  });

  it('falls back to unknown when the SBOM has no Trivy tool', () => {
    const sbom = tempFile('sbom.cdx.json', JSON.stringify({ metadata: {} }));
    expect(detectTrivyVersion(sbom)).toBe('unknown');
    expect(detectTrivyVersion(null)).toBe('unknown');
  });

  it('hashFile returns null for a missing file', () => {
    expect(hashFile(join(tmpdir(), 'does-not-exist-xyz.json'))).toBeNull();
    expect(hashFile('')).toBeNull();
  });
});
