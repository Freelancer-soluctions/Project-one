// scripts/ci/verify-transfer-digest.test.mjs
import { describe, it, expect } from 'vitest';
import {
  selectPlatformDigest,
  verifyDeterminism,
  verifyPackageManifest,
} from './verify-transfer-digest.mjs';

const INDEX_DIGEST = `sha256:${'1'.repeat(64)}`;
const AMD64_DIGEST = `sha256:${'2'.repeat(64)}`;
const ARM64_DIGEST = `sha256:${'3'.repeat(64)}`;
const ATTEST_DIGEST = `sha256:${'4'.repeat(64)}`;
const CONFIG_DIGEST = `sha256:${'5'.repeat(64)}`;
const OTHER_CONFIG = `sha256:${'6'.repeat(64)}`;

const indexManifest = {
  schemaVersion: 2,
  mediaType: 'application/vnd.oci.image.index.v1+json',
  digest: INDEX_DIGEST,
  manifests: [
    { digest: AMD64_DIGEST, platform: { os: 'linux', architecture: 'amd64' } },
    { digest: ARM64_DIGEST, platform: { os: 'linux', architecture: 'arm64' } },
    {
      digest: ATTEST_DIGEST,
      platform: { os: 'unknown', architecture: 'unknown' },
    },
  ],
};

const platformManifest = {
  schemaVersion: 2,
  mediaType: 'application/vnd.oci.image.manifest.v1+json',
  config: { digest: CONFIG_DIGEST },
  layers: [],
};

describe('selectPlatformDigest', () => {
  it('selects the linux/amd64 manifest and ignores attestations', () => {
    expect(selectPlatformDigest(indexManifest, 'linux/amd64')).toEqual({
      digest: AMD64_DIGEST,
    });
  });

  it('selects linux/arm64 when asked', () => {
    expect(selectPlatformDigest(indexManifest, 'linux/arm64')).toEqual({
      digest: ARM64_DIGEST,
    });
  });

  it('fails when the platform is absent', () => {
    expect(selectPlatformDigest(indexManifest, 'linux/s390x').error).toMatch(
      /no contiene un manifiesto/
    );
  });

  it('fails on a single manifest (no index)', () => {
    expect(selectPlatformDigest(platformManifest, 'linux/amd64').error).toMatch(
      /manifiesto único/
    );
  });

  it('fails on an invalid platform string', () => {
    expect(selectPlatformDigest(indexManifest, 'amd64').error).toMatch(
      /plataforma inválida/
    );
  });
});

describe('verifyDeterminism', () => {
  const base = {
    indexManifest,
    platformManifest,
    tarConfigDigest: CONFIG_DIGEST,
    expectedIndexDigest: INDEX_DIGEST,
  };

  it('passes when the tar config digest matches the registry', () => {
    const result = verifyDeterminism(base);
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.platformDigest).toBe(AMD64_DIGEST);
    expect(result.registryConfigDigest).toBe(CONFIG_DIGEST);
  });

  it('fails when the tar is a different image', () => {
    const result = verifyDeterminism({
      ...base,
      tarConfigDigest: OTHER_CONFIG,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/NO es la imagen publicada/);
  });

  it('fails when the inspected index is not the pushed digest', () => {
    const result = verifyDeterminism({
      ...base,
      expectedIndexDigest: `sha256:${'9'.repeat(64)}`,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/no es el digest del push/);
  });

  it('fails closed when the inspected index does not expose its digest', () => {
    // eslint-disable-next-line no-unused-vars
    const { digest: _omitted, ...indexWithoutDigest } = indexManifest;
    const result = verifyDeterminism({
      ...base,
      indexManifest: indexWithoutDigest,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/no expone un digest válido/);
  });

  it('fails closed on a malformed expected index digest', () => {
    const result = verifyDeterminism({
      ...base,
      expectedIndexDigest: 'sha256:short',
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/indexDigest esperado inválido/);
  });

  it('fails closed when config.digest is missing', () => {
    const result = verifyDeterminism({
      ...base,
      platformManifest: { layers: [] },
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/config.digest/);
  });

  it('fails closed when the tar digest is missing', () => {
    const result = verifyDeterminism({ ...base, tarConfigDigest: '' });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/tarConfigDigest inválido/);
  });
});

describe('verifyPackageManifest', () => {
  const pkg = {
    schemaVersion: 1,
    partial: false,
    indexDigest: INDEX_DIGEST,
    platformDigest: AMD64_DIGEST,
    tarConfigDigest: CONFIG_DIGEST,
  };
  const binding = {
    indexManifest,
    platformManifest,
    tarConfigDigest: CONFIG_DIGEST,
  };

  it('passes when Stage 5 sees the same platform digest and the tar is bound', () => {
    expect(
      verifyPackageManifest({ packageManifest: pkg, ...binding })
    ).toMatchObject({
      ok: true,
      errors: [],
      platformDigest: AMD64_DIGEST,
      registryConfigDigest: CONFIG_DIGEST,
    });
  });

  it('fails when the registry reports another platform digest', () => {
    const result = verifyPackageManifest({
      packageManifest: { ...pkg, platformDigest: `sha256:${'8'.repeat(64)}` },
      ...binding,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/posible sustitución/);
  });

  it('fails when the tar being deployed is not the attested image', () => {
    const result = verifyPackageManifest({
      packageManifest: pkg,
      ...binding,
      tarConfigDigest: OTHER_CONFIG,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/NO es la imagen atestada/);
  });

  it('fails closed when the platform manifest is missing', () => {
    const result = verifyPackageManifest({
      packageManifest: pkg,
      ...binding,
      platformManifest: null,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/config.digest/);
  });

  it('fails closed when the tar config digest is missing', () => {
    const result = verifyPackageManifest({
      packageManifest: pkg,
      ...binding,
      tarConfigDigest: '',
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/tarConfigDigest inválido/);
  });

  it('fails on a partial (PR) manifest', () => {
    const result = verifyPackageManifest({
      packageManifest: { ...pkg, partial: true, platformDigest: null },
      ...binding,
    });
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toMatch(/parcial/);
  });

  it('fails when the package manifest is missing', () => {
    expect(
      verifyPackageManifest({ packageManifest: null, ...binding }).ok
    ).toBe(false);
  });
});
