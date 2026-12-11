import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  commitImageTag,
  evaluateDrift,
  latestPatchPerMinor,
  parseTag,
} from './drift-detection.mjs';

const SCRIPT = fileURLToPath(new URL('./drift-detection.mjs', import.meta.url));

const DIGEST_A = `sha256:${'a'.repeat(64)}`;
const DIGEST_B = `sha256:${'b'.repeat(64)}`;
const COMMIT = 'abcdef1234567890';

function release(overrides = {}) {
  const parsed = parseTag(overrides.tag ?? 'v1.2.3');
  return {
    ...parsed,
    commit: COMMIT,
    commitTag: commitImageTag(COMMIT),
    digest: DIGEST_A,
    commitDigest: DIGEST_A,
    ...overrides,
  };
}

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

function writeJson(value) {
  const dir = mkdtempSync(path.join(tmpdir(), 'drift-'));
  const file = path.join(dir, 'input.json');
  writeFileSync(file, JSON.stringify(value), 'utf8');
  return file;
}

describe('parseTag', () => {
  it('parses stable release tags', () => {
    expect(parseTag('v1.4.2')).toEqual({
      tag: 'v1.4.2',
      version: '1.4.2',
      major: 1,
      minor: 4,
      patch: 2,
      prerelease: null,
    });
  });

  it('parses pre-release tags', () => {
    expect(parseTag('v2.0.0-rc.1')).toMatchObject({
      version: '2.0.0-rc.1',
      prerelease: 'rc.1',
    });
  });

  it('ignores non-release tags', () => {
    for (const value of ['v1.4', 'latest', 'sha-abcdef1', 'v01.2.3', '']) {
      expect(parseTag(value)).toBeNull();
    }
  });
});

describe('commitImageTag', () => {
  it('derives the immutable image tag from the commit', () => {
    expect(commitImageTag(COMMIT)).toBe('sha-abcdef1');
  });
});

describe('evaluateDrift', () => {
  it('is clean when each release tag matches its commit tag digest', () => {
    expect(evaluateDrift({ releases: [release()] })).toEqual({
      findings: [],
      ok: true,
    });
  });

  it('reports a mutated version tag', () => {
    const { findings, ok } = evaluateDrift({
      releases: [release({ digest: DIGEST_B })],
    });

    expect(ok).toBe(false);
    expect(findings[0]).toMatchObject({ type: 'digest-drift', tag: 'v1.2.3' });
    expect(findings[0].message).toContain('TAG MUTADO');
  });

  it('reports a version tag missing from the registry', () => {
    const { findings } = evaluateDrift({
      releases: [release({ digest: null })],
    });
    expect(findings[0].type).toBe('missing-version-tag');
  });

  it('cannot verify a version tag without its immutable commit tag', () => {
    const { findings } = evaluateDrift({
      releases: [release({ commitDigest: null })],
    });
    expect(findings[0].type).toBe('missing-commit-tag');
  });

  it('reports an outdated or mutated major.minor alias', () => {
    const { findings } = evaluateDrift({
      releases: [release()],
      minorAliases: [
        { alias: '1.2', digest: DIGEST_B, expectedDigest: DIGEST_A },
      ],
    });
    expect(findings[0]).toMatchObject({
      type: 'minor-alias-drift',
      tag: '1.2',
    });
  });

  it('reports a missing major.minor alias', () => {
    const { findings } = evaluateDrift({
      releases: [release()],
      minorAliases: [{ alias: '1.2', digest: null, expectedDigest: DIGEST_A }],
    });
    expect(findings[0].type).toBe('missing-minor-alias');
  });

  it('ignores a minor alias with no stable release behind it', () => {
    const pre = release({ tag: 'v1.3.0-rc.1' });
    expect(latestPatchPerMinor([pre])).toEqual([]);
    expect(
      evaluateDrift({
        releases: [pre],
        minorAliases: [{ alias: '1.3', digest: null, expectedDigest: null }],
      }).findings
    ).toEqual([]);
  });
});

describe('latestPatchPerMinor', () => {
  it('picks the highest stable patch of each minor and ignores pre-releases', () => {
    const releases = [
      release({ tag: 'v1.2.3' }),
      release({ tag: 'v1.2.4', digest: DIGEST_B }),
      release({ tag: 'v1.3.0' }),
      release({ tag: 'v1.3.1-rc.1' }),
    ];

    expect(latestPatchPerMinor(releases)).toEqual([
      { alias: '1.2', expectedDigest: DIGEST_B },
      { alias: '1.3', expectedDigest: DIGEST_A },
    ]);
  });
});

describe('drift-detection (CLI)', () => {
  it('exits 0 and reports no drift with injected data', () => {
    const releases = writeJson([{ tag: 'v1.2.3', commit: COMMIT }]);
    const digests = writeJson({
      'v1.2.3': DIGEST_A,
      'sha-abcdef1': DIGEST_A,
      1.2: DIGEST_A,
    });

    const { status, stdout } = runCli([
      '--image',
      'ghcr.io/owner/repo',
      '--releases-json',
      releases,
      '--digests-json',
      digests,
    ]);

    expect(status).toBe(0);
    expect(stdout).toContain('Sin drift');
  });

  it('emits a workflow warning on drift and stays green by default', () => {
    const releases = writeJson([{ tag: 'v1.2.3', commit: COMMIT }]);
    const digests = writeJson({
      'v1.2.3': DIGEST_B,
      'sha-abcdef1': DIGEST_A,
      1.2: DIGEST_B,
    });

    const { status, stdout } = runCli([
      '--image',
      'ghcr.io/owner/repo',
      '--releases-json',
      releases,
      '--digests-json',
      digests,
    ]);

    expect(status).toBe(0);
    expect(stdout).toContain('::warning::[tag-immutability]');
    expect(stdout).toContain('TAG MUTADO');
  });

  it('exits 1 with --fail-on-drift', () => {
    const releases = writeJson([{ tag: 'v1.2.3', commit: COMMIT }]);
    const digests = writeJson({
      'v1.2.3': DIGEST_B,
      'sha-abcdef1': DIGEST_A,
    });

    const { status, stderr } = runCli([
      '--image',
      'ghcr.io/owner/repo',
      '--releases-json',
      releases,
      '--digests-json',
      digests,
      '--fail-on-drift',
    ]);

    expect(status).toBe(1);
    expect(stderr).toContain('hallazgo(s) de drift');
  });

  it('exits 1 without --image', () => {
    const { status, stderr } = runCli([]);
    expect(status).toBe(1);
    expect(stderr).toContain('Usage:');
  });
});
