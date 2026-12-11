import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { verifyPublishedDigest } from './published-digest-verify.mjs';

const SCRIPT = fileURLToPath(
  new URL('./published-digest-verify.mjs', import.meta.url)
);

const CONFIG = `sha256:${'a'.repeat(64)}`;
const OTHER_CONFIG = `sha256:${'b'.repeat(64)}`;
const MANIFEST_DIGEST = `sha256:${'c'.repeat(64)}`;
const OTHER_MANIFEST_DIGEST = `sha256:${'d'.repeat(64)}`;

function manifest({ configDigest = CONFIG, digest = MANIFEST_DIGEST } = {}) {
  return {
    schemaVersion: 2,
    mediaType: 'application/vnd.oci.image.manifest.v1+json',
    config: {
      mediaType: 'application/vnd.oci.image.config.v1+json',
      digest: configDigest,
      size: 1234,
    },
    layers: [],
    digest,
  };
}

describe('verifyPublishedDigest', () => {
  it('accepts a published tag whose config digest is the verified one', () => {
    const result = verifyPublishedDigest({
      publishedManifest: manifest(),
      expectedConfigDigest: CONFIG,
    });

    expect(result).toEqual({
      ok: true,
      errors: [],
      digest: MANIFEST_DIGEST,
      configDigest: CONFIG,
    });
  });

  it('rejects a digest mismatch (post-push verification is not tautological)', () => {
    const result = verifyPublishedDigest({
      publishedManifest: manifest({ configDigest: OTHER_CONFIG }),
      expectedConfigDigest: CONFIG,
      expectedTag: 'sha-abc1234',
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('DIGEST MISMATCH');
  });

  it('rejects an index: publish promotes a single platform', () => {
    const result = verifyPublishedDigest({
      publishedManifest: {
        schemaVersion: 2,
        mediaType: 'application/vnd.oci.image.index.v1+json',
        manifests: [{ digest: CONFIG }],
        digest: MANIFEST_DIGEST,
      },
      expectedConfigDigest: CONFIG,
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('ÍNDICE');
  });

  it('fails closed when the manifest has no usable config digest', () => {
    const result = verifyPublishedDigest({
      publishedManifest: {},
      expectedConfigDigest: CONFIG,
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('config.digest');
  });

  it('rejects a tag overwritten between publish and digest-gate', () => {
    const result = verifyPublishedDigest({
      publishedManifest: manifest({ digest: OTHER_MANIFEST_DIGEST }),
      expectedConfigDigest: CONFIG,
      expectedDigest: MANIFEST_DIGEST,
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('sobrescrito');
  });

  it('rejects a missing or invalid expected config digest', () => {
    const result = verifyPublishedDigest({
      publishedManifest: manifest(),
      expectedConfigDigest: 'not-a-digest',
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('expectedConfigDigest');
  });
});

describe('published-digest-verify (CLI)', () => {
  const writeManifest = (value) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'published-digest-'));
    const file = path.join(dir, 'manifest.json');
    writeFileSync(file, JSON.stringify(value), 'utf8');
    return file;
  };

  it('prints the published digest on success', () => {
    const stdout = execFileSync(
      process.execPath,
      [
        SCRIPT,
        '--manifest-json',
        writeManifest(manifest()),
        '--expected-config-digest',
        CONFIG,
        '--expected-tag',
        'sha-abc1234',
      ],
      { stdio: 'pipe', encoding: 'utf8' }
    );

    expect(stdout.trim()).toBe(MANIFEST_DIGEST);
  });

  it('exits 1 on a digest mismatch', () => {
    let status = 0;
    let stderr = '';
    try {
      execFileSync(
        process.execPath,
        [
          SCRIPT,
          '--manifest-json',
          writeManifest(manifest({ configDigest: OTHER_CONFIG })),
          '--expected-config-digest',
          CONFIG,
        ],
        { stdio: 'pipe', encoding: 'utf8' }
      );
    } catch (error) {
      status = error.status;
      stderr = error.stderr ?? '';
    }

    expect(status).toBe(1);
    expect(stderr).toContain('DIGEST MISMATCH');
  });

  it('exits 1 when the manifest file cannot be read', () => {
    let status = 0;
    try {
      execFileSync(
        process.execPath,
        [
          SCRIPT,
          '--manifest-json',
          path.join(tmpdir(), 'does-not-exist', 'manifest.json'),
          '--expected-config-digest',
          CONFIG,
        ],
        { stdio: 'pipe', encoding: 'utf8' }
      );
    } catch (error) {
      status = error.status;
    }

    expect(status).toBe(1);
  });
});
