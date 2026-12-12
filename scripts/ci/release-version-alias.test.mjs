import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  parseReleaseVersion,
  releaseAliasTags,
  verifyAliasDigest,
} from './release-version-alias.mjs';

const SCRIPT = fileURLToPath(
  new URL('./release-version-alias.mjs', import.meta.url)
);
const DIGEST = `sha256:${'a'.repeat(64)}`;
const OTHER_DIGEST = `sha256:${'b'.repeat(64)}`;

function runCli(args) {
  try {
    return {
      status: 0,
      stdout: execFileSync(process.execPath, [SCRIPT, ...args], {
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

describe('parseReleaseVersion', () => {
  it('accepts git tags with and without the v prefix', () => {
    expect(parseReleaseVersion('v1.4.2')).toEqual({
      version: '1.4.2',
      major: 1,
      minor: 4,
      patch: 2,
      prerelease: null,
    });
    expect(parseReleaseVersion('1.4.2')?.version).toBe('1.4.2');
  });

  it('accepts pre-release versions', () => {
    expect(parseReleaseVersion('v1.5.0-beta.1')).toMatchObject({
      version: '1.5.0-beta.1',
      prerelease: 'beta.1',
    });
  });

  it('rejects non-semver input', () => {
    for (const value of ['v1.4', 'release-1.4.2', '', 'v01.4.2', undefined]) {
      expect(parseReleaseVersion(value)).toBeNull();
    }
  });
});

describe('releaseAliasTags', () => {
  it('creates the exact version and major.minor aliases for a stable release', () => {
    expect(releaseAliasTags('v1.4.2')).toEqual(['1.4.2', '1.4']);
  });

  it('never creates a major.minor alias for a pre-release', () => {
    expect(releaseAliasTags('v1.5.0-beta.1')).toEqual(['1.5.0-beta.1']);
  });

  it('returns no aliases for an invalid version', () => {
    expect(releaseAliasTags('nope')).toEqual([]);
  });
});

describe('verifyAliasDigest', () => {
  it('accepts an alias that points at the published digest', () => {
    expect(verifyAliasDigest({ digest: DIGEST }, DIGEST, '1.4.2')).toEqual({
      ok: true,
      errors: [],
    });
  });

  it('rejects an alias that points somewhere else', () => {
    const result = verifyAliasDigest({ digest: OTHER_DIGEST }, DIGEST, '1.4');
    expect(result.ok).toBe(false);
    expect(result.errors.join('\n')).toContain('1.4');
  });

  it('fails closed without a usable digest on either side', () => {
    expect(verifyAliasDigest({}, DIGEST).ok).toBe(false);
    expect(verifyAliasDigest({ digest: DIGEST }, 'nope').ok).toBe(false);
  });
});

describe('release-version-alias (CLI)', () => {
  it('dry-run prints one buildx promotion per alias and creates nothing', () => {
    const { status, stdout } = runCli([
      '--image',
      'ghcr.io/owner/repo',
      '--tag',
      'v1.4.2',
      '--digest',
      DIGEST,
      '--dry-run',
    ]);

    expect(status).toBe(0);
    expect(stdout).toContain(
      `[dry-run] docker buildx imagetools create -t ghcr.io/owner/repo:1.4.2 ghcr.io/owner/repo@${DIGEST}`
    );
    expect(stdout).toContain(
      `[dry-run] docker buildx imagetools create -t ghcr.io/owner/repo:1.4 ghcr.io/owner/repo@${DIGEST}`
    );
    expect(stdout).toContain('no se creó ningún alias');
  });

  it('exits 1 on an invalid digest', () => {
    const { status, stderr } = runCli([
      '--image',
      'ghcr.io/owner/repo',
      '--tag',
      'v1.4.2',
      '--digest',
      'sha256:short',
      '--dry-run',
    ]);

    expect(status).toBe(1);
    expect(stderr).toContain('digest publicado inválido');
  });

  it('exits 1 on a non-semver tag', () => {
    const { status, stderr } = runCli([
      '--image',
      'ghcr.io/owner/repo',
      '--tag',
      'release',
      '--digest',
      DIGEST,
      '--dry-run',
    ]);

    expect(status).toBe(1);
    expect(stderr).toContain('versión no válida');
  });

  it('exits 1 without the required arguments', () => {
    const { status, stderr } = runCli(['--image', 'ghcr.io/owner/repo']);
    expect(status).toBe(1);
    expect(stderr).toContain('Usage:');
  });
});
