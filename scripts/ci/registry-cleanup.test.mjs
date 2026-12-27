import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
  API_BASE,
  assertApplyAllowed,
  attestationSubjectDigest,
  collectProtectedDigests,
  createVersionDeleter,
  DEFAULT_MAX_DELETE,
  DEFAULT_RETENTION_DAYS,
  executeCleanup,
  isAttestationVersion,
  isCompleteDigest,
  isPlatformManifest,
  normalizeDigestList,
  packageVersionUrl,
  parseDigestRef,
  planCleanup,
  RESTORE_WINDOW_DAYS,
} from './registry-cleanup.mjs';

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
);
const workflow = readFileSync(
  path.join(REPO_ROOT, '.github/workflows/registry-cleanup.yml'),
  'utf8'
);

const NOW = '2026-12-22T00:00:00.000Z';
const NOW_MS = new Date(NOW).getTime();
const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days) => new Date(NOW_MS - days * DAY_MS).toISOString();

const DIGEST_A = `sha256:${'a'.repeat(64)}`;
const DIGEST_B = `sha256:${'b'.repeat(64)}`;
const DIGEST_C = `sha256:${'c'.repeat(64)}`;
const DIGEST_D = `sha256:${'d'.repeat(64)}`;
const IMAGE = '123456789012.dkr.ecr.us-east-1.amazonaws.com/project-one-server';
const REF_A = `${IMAGE}@${DIGEST_A}`;

function completeVersion({
  id,
  digest,
  tags = [],
  createdAt = daysAgo(120),
  mediaType = 'application/vnd.oci.image.index.v1+json',
  annotations = {},
}) {
  return {
    id,
    name: digest,
    created_at: createdAt,
    metadata: {
      container: {
        tags,
        mediaType,
        annotations,
      },
    },
  };
}

function attestationVersion({
  id,
  subjectDigest,
  tag,
  digest,
  createdAt = daysAgo(120),
}) {
  return {
    id,
    name: digest ?? `sha256:${String(id).padStart(64, 'f')}`,
    created_at: createdAt,
    metadata: {
      container: {
        tags: tag ? [tag] : [],
        annotations: subjectDigest
          ? {
              'vnd.docker.reference.type': 'attestation-manifest',
              'vnd.docker.reference.digest': subjectDigest,
            }
          : { 'vnd.docker.reference.type': 'attestation-manifest' },
      },
    },
  };
}

describe('registry-cleanup digest parsing', () => {
  it('accepts complete digests and repo@digest refs', () => {
    expect(parseDigestRef(DIGEST_A)).toBe(DIGEST_A);
    expect(parseDigestRef(REF_A)).toBe(DIGEST_A);
    expect(normalizeDigestList(`${REF_A}, ${DIGEST_B}\n${REF_A}`)).toEqual([
      DIGEST_A,
      DIGEST_B,
    ]);
  });

  it('rejects tags and malformed digests (fail-closed)', () => {
    expect(parseDigestRef('ghcr.io/org/repo:latest')).toBeNull();
    expect(parseDigestRef(`${IMAGE}@sha256:abc`)).toBeNull();
    expect(() => normalizeDigestList('repo:latest', 'deployed')).toThrow(
      'no fijada por digest completo'
    );
  });
});

describe('registry-cleanup version classification', () => {
  it('detects attestation bundles (tag, mediaType, annotation)', () => {
    expect(
      isAttestationVersion({
        metadata: { container: { tags: [`sha256-${'a'.repeat(64)}.att`] } },
      })
    ).toBe(true);
    expect(
      isAttestationVersion({ metadata: { container: { tags: ['pkg.sbom'] } } })
    ).toBe(true);
    expect(
      isAttestationVersion({
        metadata: {
          container: { mediaType: 'application/vnd.oci.attestation' },
        },
      })
    ).toBe(true);
    expect(
      isAttestationVersion(
        attestationVersion({ id: 9, subjectDigest: DIGEST_A })
      )
    ).toBe(true);
  });

  it('detects platform manifests (child)', () => {
    expect(
      isPlatformManifest({
        metadata: {
          container: {
            annotations: { 'vnd.docker.reference.type': 'child' },
          },
        },
      })
    ).toBe(true);
    expect(
      isPlatformManifest(completeVersion({ id: 1, digest: DIGEST_A }))
    ).toBe(false);
  });

  it('only treats tagged or index versions as complete digests', () => {
    expect(
      isCompleteDigest(
        completeVersion({ id: 1, digest: DIGEST_A, tags: ['sha-abc1234'] })
      )
    ).toBe(true);
    expect(isCompleteDigest(completeVersion({ id: 2, digest: DIGEST_B }))).toBe(
      true
    );
    // untagged single-platform manifest -> never deleted blindly
    expect(
      isCompleteDigest(
        completeVersion({
          id: 3,
          digest: DIGEST_C,
          mediaType: 'application/vnd.oci.image.manifest.v1+json',
        })
      )
    ).toBe(false);
    expect(
      isCompleteDigest(attestationVersion({ id: 4, subjectDigest: DIGEST_A }))
    ).toBe(false);
  });

  it('resolves the attestation subject digest', () => {
    expect(
      attestationSubjectDigest(
        attestationVersion({ id: 5, subjectDigest: DIGEST_A })
      )
    ).toBe(DIGEST_A);
    expect(
      attestationSubjectDigest(
        attestationVersion({
          id: 6,
          tag: `sha256-${'b'.repeat(64)}.att`,
        })
      )
    ).toBe(DIGEST_B);
    expect(attestationSubjectDigest(attestationVersion({ id: 7 }))).toBeNull();
  });
});

describe('registry-cleanup protected digests', () => {
  it('protects deployed, previous prod and release-linked within retention', () => {
    const protectedSet = collectProtectedDigests({
      deployed: [REF_A, `${IMAGE}@${DIGEST_B}`],
      previousProd: [REF_A],
      releases: [
        { digest: DIGEST_C, createdAt: daysAgo(10) },
        { digest: DIGEST_D, createdAt: daysAgo(120) },
      ],
      now: NOW,
      retentionDays: DEFAULT_RETENTION_DAYS,
    });
    expect(protectedSet.has(DIGEST_A)).toBe(true);
    expect(protectedSet.has(DIGEST_B)).toBe(true);
    expect(protectedSet.has(DIGEST_C)).toBe(true);
    // release outside retention is not protected
    expect(protectedSet.has(DIGEST_D)).toBe(false);
  });

  it('fails closed on malformed protected refs or release dates', () => {
    expect(() =>
      collectProtectedDigests({ deployed: ['repo:latest'], now: NOW })
    ).toThrow('no fijada por digest completo');
    expect(() =>
      collectProtectedDigests({
        releases: [{ digest: DIGEST_A, createdAt: 'not-a-date' }],
        now: NOW,
      })
    ).toThrow('createdAt inválido');
    expect(() =>
      collectProtectedDigests({
        releases: [{ digest: 'sha256:short', createdAt: daysAgo(1) }],
        now: NOW,
      })
    ).toThrow('digest inválido');
  });
});

describe('registry-cleanup plan', () => {
  it('excludes protected, recent, attestation and platform versions', () => {
    const protectedDigests = new Set([DIGEST_A]);
    const versions = [
      completeVersion({ id: 10, digest: DIGEST_A, tags: ['sha-aaa'] }),
      completeVersion({
        id: 11,
        digest: DIGEST_B,
        tags: ['sha-bbb'],
        createdAt: daysAgo(30),
      }),
      completeVersion({
        id: 12,
        digest: DIGEST_C,
        tags: ['sha-ccc'],
        createdAt: daysAgo(120),
      }),
      completeVersion({
        id: 13,
        digest: DIGEST_D,
        mediaType: 'application/vnd.oci.image.manifest.v1+json',
        createdAt: daysAgo(200),
      }),
      attestationVersion({ id: 14, subjectDigest: DIGEST_C }),
    ];
    const plan = planCleanup({
      versions,
      protectedDigests,
      now: NOW,
    });
    expect(plan.toDelete.map((item) => item.digest)).toEqual([DIGEST_C]);
    expect(plan.toDelete[0].attestations.map((a) => a.id)).toEqual([14]);
    const reasons = Object.fromEntries(
      plan.skipped.map((item) => [item.digest, item.reason])
    );
    expect(reasons[DIGEST_A]).toBe('protected');
    expect(reasons[DIGEST_B]).toBe('within-retention');
    expect(reasons[DIGEST_D]).toBe('untagged-not-complete');
    expect(plan.skipped.some((item) => item.reason === 'attestation')).toBe(
      true
    );
  });

  it('skips versions with unknown age and duplicate digests', () => {
    const versions = [
      completeVersion({
        id: 20,
        digest: DIGEST_A,
        tags: ['sha-aaa'],
        createdAt: null,
      }),
      completeVersion({
        id: 21,
        digest: DIGEST_B,
        tags: ['sha-bbb'],
        createdAt: daysAgo(150),
      }),
      completeVersion({
        id: 22,
        digest: DIGEST_B,
        tags: ['sha-bbb2'],
        createdAt: daysAgo(150),
      }),
    ];
    const plan = planCleanup({
      versions,
      protectedDigests: new Set(),
      now: NOW,
    });
    expect(plan.toDelete.map((item) => item.digest)).toEqual([DIGEST_B]);
    expect(plan.skipped.find((i) => i.id === 20).reason).toBe('unknown-age');
    expect(plan.skipped.find((i) => i.id === 22).reason).toBe(
      'duplicate-digest'
    );
  });

  it('enforces the per-run cap and deletes the oldest first', () => {
    const versions = [
      completeVersion({
        id: 30,
        digest: DIGEST_A,
        tags: ['sha-aaa'],
        createdAt: daysAgo(300),
      }),
      completeVersion({
        id: 31,
        digest: DIGEST_B,
        tags: ['sha-bbb'],
        createdAt: daysAgo(200),
      }),
      completeVersion({
        id: 32,
        digest: DIGEST_C,
        tags: ['sha-ccc'],
        createdAt: daysAgo(100),
      }),
    ];
    const plan = planCleanup({
      versions,
      protectedDigests: new Set(),
      maxDelete: 2,
      now: NOW,
    });
    expect(plan.candidates).toHaveLength(3);
    expect(plan.toDelete.map((item) => item.digest)).toEqual([
      DIGEST_A,
      DIGEST_B,
    ]);
    expect(plan.overflow.map((item) => item.digest)).toEqual([DIGEST_C]);
    expect(plan.capped).toBe(true);
    expect(DEFAULT_MAX_DELETE).toBe(5);
    expect(RESTORE_WINDOW_DAYS).toBe(30);
  });

  it('fails closed on invalid protected digests or bad options', () => {
    expect(() =>
      planCleanup({
        versions: [],
        protectedDigests: new Set(['not-a-digest']),
        now: NOW,
      })
    ).toThrow('protegidos: digest inválido');
    expect(() =>
      planCleanup({ versions: [], maxDelete: -1, now: NOW })
    ).toThrow('maxDelete inválido');
    expect(() =>
      planCleanup({ versions: [], retentionDays: 0, now: NOW })
    ).toThrow('retentionDays inválido');
  });
});

describe('registry-cleanup destructive guard', () => {
  it('defaults to dry-run without allowlist', () => {
    expect(assertApplyAllowed({ apply: false })).toEqual({ mode: 'dry-run' });
  });

  it('requires package and allowlist match in apply mode', () => {
    expect(() => assertApplyAllowed({ apply: true })).toThrow(
      '--package <owner/name>'
    );
    expect(() =>
      assertApplyAllowed({
        apply: true,
        packageName: 'org/project-one',
        allowedPackage: '',
      })
    ).toThrow('REGISTRY_CLEANUP_PACKAGE no configurado');
    expect(() =>
      assertApplyAllowed({
        apply: true,
        packageName: 'org/project-one',
        allowedPackage: 'org/throwaway',
      })
    ).toThrow('no coincide');
    expect(
      assertApplyAllowed({
        apply: true,
        packageName: 'org/project-one',
        allowedPackage: 'org/project-one',
      })
    ).toEqual({ mode: 'apply' });
  });
});

describe('registry-cleanup execution', () => {
  function buildPlan() {
    const versions = [
      completeVersion({
        id: 40,
        digest: DIGEST_A,
        tags: ['sha-aaa'],
        createdAt: daysAgo(300),
      }),
      attestationVersion({ id: 41, subjectDigest: DIGEST_A }),
      completeVersion({
        id: 42,
        digest: DIGEST_B,
        tags: ['sha-bbb'],
        createdAt: daysAgo(200),
      }),
    ];
    return planCleanup({ versions, protectedDigests: new Set(), now: NOW });
  }

  it('dry-run does not call deleteVersion', async () => {
    const deleteVersion = vi.fn();
    const result = await executeCleanup({
      plan: buildPlan(),
      deleteVersion,
      apply: false,
    });
    expect(result.dryRun).toBe(true);
    expect(result.planned).toHaveLength(2);
    expect(deleteVersion).not.toHaveBeenCalled();
  });

  it('apply deletes attestation before its digest', async () => {
    const calls = [];
    const deleteVersion = vi.fn(async (version) => {
      calls.push(`${version.role}:${version.id}`);
    });
    const result = await executeCleanup({
      plan: buildPlan(),
      deleteVersion,
      apply: true,
      delayMs: 0,
    });
    expect(result.dryRun).toBe(false);
    expect(result.failed).toEqual([]);
    expect(calls).toEqual(['attestation:41', 'digest:40', 'digest:42']);
  });

  it('does not delete a digest when its attestation deletion fails', async () => {
    const deleteVersion = vi.fn(async (version) => {
      if (version.role === 'attestation') throw new Error('boom');
    });
    const result = await executeCleanup({
      plan: buildPlan(),
      deleteVersion,
      apply: true,
      delayMs: 0,
    });
    expect(
      result.failed.some(
        (item) =>
          item.role === 'digest' &&
          item.digest === DIGEST_A &&
          /attestation/.test(item.error)
      )
    ).toBe(true);
    // DIGEST_B still deleted
    expect(result.deleted.some((item) => item.digest === DIGEST_B)).toBe(true);
  });

  it('sleeps between batches for rate limiting', async () => {
    const sleep = vi.fn(async () => {});
    const deleteVersion = vi.fn(async () => {});
    await executeCleanup({
      plan: buildPlan(),
      deleteVersion,
      apply: true,
      batchSize: 1,
      delayMs: 250,
      sleep,
    });
    expect(deleteVersion).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledWith(250);
  });

  it('reports a failed digest deletion without throwing', async () => {
    const deleteVersion = vi.fn(async (version) => {
      if (version.role === 'digest') throw new Error('HTTP 500');
    });
    const result = await executeCleanup({
      plan: buildPlan(),
      deleteVersion,
      apply: true,
      delayMs: 0,
    });
    expect(result.failed.filter((f) => f.role === 'digest')).toHaveLength(2);
  });
});

describe('registry-cleanup GitHub API client', () => {
  it('builds package version URLs for orgs and users', () => {
    expect(
      packageVersionUrl({ owner: 'acme', packageName: 'project-one' })
    ).toBe(`${API_BASE}/orgs/acme/packages/container/project-one/versions`);
    expect(
      packageVersionUrl({
        owner: 'acme',
        ownerType: 'user',
        packageName: 'project-one',
        versionId: 42,
      })
    ).toBe(`${API_BASE}/users/acme/packages/container/project-one/versions/42`);
  });

  it('sends DELETE with auth headers and accepts 204', async () => {
    const fetchImpl = vi.fn(async () => ({ status: 204 }));
    const deleteVersion = createVersionDeleter({
      token: 'secret-token',
      owner: 'acme',
      packageName: 'project-one',
      fetchImpl,
    });
    await deleteVersion({ id: 42, digest: DIGEST_A });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(
      `${API_BASE}/orgs/acme/packages/container/project-one/versions/42`
    );
    expect(init.method).toBe('DELETE');
    expect(init.headers.Authorization).toBe('Bearer secret-token');
  });

  it('throws on HTTP errors and missing token/id (fail-closed)', async () => {
    expect(() =>
      createVersionDeleter({ token: '', owner: 'acme', packageName: 'pkg' })
    ).toThrow('GH_TOKEN requerido');
    const fetchImpl = vi.fn(async () => ({ status: 403 }));
    const deleteVersion = createVersionDeleter({
      token: 'secret-token',
      owner: 'acme',
      packageName: 'project-one',
      fetchImpl,
    });
    await expect(deleteVersion({ id: 42, digest: DIGEST_A })).rejects.toThrow(
      'HTTP 403'
    );
    await expect(deleteVersion({ digest: DIGEST_A })).rejects.toThrow(
      'versión sin id'
    );
  });
});

describe('registry-cleanup workflow wiring', () => {
  it('runs weekly with workflow_dispatch and dry-run default', () => {
    expect(workflow).toMatch(/^ {2}schedule:\s*$/m);
    expect(workflow).toMatch(/^\s*-\s*cron:\s*'0 5 \* \* 0'\s*$/m);
    expect(workflow).toMatch(/^ {2}workflow_dispatch:\s*$/m);
    expect(workflow).toContain("description: 'Enable destructive deletion");
    expect(workflow).toMatch(/default: 'false'/);
    expect(workflow).toContain(
      "APPLY: ${{ github.event_name == 'workflow_dispatch' && inputs.apply || 'false' }}"
    );
  });

  it('protects deployed staging/prod and previous prod digests (fail-closed)', () => {
    expect(workflow).toContain('project-one-staging');
    expect(workflow).toContain('project-one-prod');
    expect(workflow).toContain('aws ecs describe-services');
    expect(workflow).toContain('aws ecs describe-task-definition');
    expect(workflow).toContain('digest-rescan.mjs --check-ref');
    expect(workflow).toContain('revisión previa');
    expect(workflow).toContain('previousProd: [$prev]');
  });

  it('protects release-linked digests within retention', () => {
    expect(workflow).toContain("git tag --list 'v*.*.*'");
    expect(workflow).toContain('release-links.jsonl');
    expect(workflow).toContain("RETENTION_DAYS: '90'");
    expect(workflow).toContain('releases: ($releases[0] // [])');
  });

  it('enforces the per-run cap and allowlist before destructive deletion', () => {
    expect(workflow).toContain("default: '5'");
    expect(workflow).toContain('--max-delete "${MAX_DELETE}"');
    expect(workflow).toContain('vars.REGISTRY_CLEANUP_PACKAGE');
    expect(workflow).toContain('Borrado real bloqueado');
    expect(workflow).toContain('ARGS+=(--apply)');
  });

  it('has least-privilege permissions and pinned actions', () => {
    expect(workflow).toMatch(/^ {2}contents: read\s*$/m);
    expect(workflow).toMatch(/^ {6}packages: write\s*$/m);
    expect(workflow).toMatch(/^ {6}id-token: write\s*$/m);
    expect(workflow).toContain('step-security/harden-runner@');
    expect(workflow).toContain(
      'actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09'
    );
    expect(workflow).toContain(
      'aws-actions/configure-aws-credentials@e1253824e5c10ff9df46874f81ed3ec929e19cfd'
    );
    expect(workflow).toContain(
      'actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9'
    );
  });

  it('fails closed without AWS role/account and uploads 90-day evidence', () => {
    expect(workflow).toContain('vars.AWS_ROLE_ARN no configurado');
    expect(workflow).toContain('vars.AWS_ACCOUNT_ID no configurado');
    expect(workflow).toMatch(
      /name: Upload registry cleanup evidence\s+if: always\(\)\s+uses: actions\/upload-artifact@/
    );
    expect(workflow).toContain('evidence-registry-cleanup-');
    expect(workflow).toContain('retention-days: 90');
  });
});
