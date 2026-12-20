import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { afterAll, describe, expect, it } from 'vitest';
import {
  INVENTORY_KIND,
  POLICY_REPORT_KIND,
  REPORT_KIND,
  buildInventory,
  planRetention,
  validatePolicy,
} from './evidence-retention.mjs';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CLI = path.join(ROOT, 'scripts', 'ci', 'evidence-retention.mjs');
const POLICY = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'config', 'evidence-retention.json'), 'utf8')
);
const SAMPLE = JSON.parse(
  fs.readFileSync(
    path.join(ROOT, 'config', 'evidence-retention.sample-inventory.json'),
    'utf8'
  )
);
const WORKFLOW_PATH = path.join(
  ROOT,
  '.github',
  'workflows',
  'evidence-retention.yml'
);
const WORKFLOW_TEXT = fs.readFileSync(WORKFLOW_PATH, 'utf8');
const WORKFLOW = parse(WORKFLOW_TEXT);
const MODULE_MAIN = fs.readFileSync(
  path.join(ROOT, 'infrastructure', 'modules', 'evidence-retention', 'main.tf'),
  'utf8'
);
const MODULE_VARS = fs.readFileSync(
  path.join(
    ROOT,
    'infrastructure',
    'modules',
    'evidence-retention',
    'variables.tf'
  ),
  'utf8'
);
const STAGING_MAIN = fs.readFileSync(
  path.join(ROOT, 'infrastructure', 'envs', 'staging', 'main.tf'),
  'utf8'
);
const STAGING_VARS = fs.readFileSync(
  path.join(ROOT, 'infrastructure', 'envs', 'staging', 'variables.tf'),
  'utf8'
);
const NOW = new Date('2026-12-20T12:00:00Z');

const createdDirs = [];
afterAll(() => {
  for (const dir of createdDirs)
    fs.rmSync(dir, { recursive: true, force: true });
});

function tmpDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evidence-retention-'));
  createdDirs.push(dir);
  return dir;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function inventory(artifacts) {
  return { environment: 'staging', artifacts };
}

function artifact(overrides = {}) {
  return {
    id: 'artifact:1',
    sourceId: '1',
    name: 'coverage',
    class: 'A',
    store: 'github-artifact',
    createdAt: '2026-12-15T00:00:00Z',
    retentionDays: 14,
    ...overrides,
  };
}

describe('retention classes A/B/C and periods (task 1.1)', () => {
  it('defines classes A (7-30d), B (90d -> archive 365d), C (immutable 2555d)', () => {
    expect(validatePolicy(POLICY)).toEqual([]);
    expect(POLICY.classes.A.minRetentionDays).toBe(7);
    expect(POLICY.classes.A.maxRetentionDays).toBe(30);
    expect(POLICY.classes.A.store).toBe('github-artifact');
    expect(POLICY.classes.B.githubRetentionDays).toBe(90);
    expect(POLICY.classes.B.archiveLeadDays).toBe(7);
    expect(POLICY.classes.B.archiveRetentionDays).toBe(365);
    expect(POLICY.classes.B.store).toBe('s3-archive');
    expect(POLICY.classes.C.store).toBe('s3-object-lock');
    expect(POLICY.classes.C.minimumRetentionDays).toBe(2555);
    expect(POLICY.classes.C.retentionDays).toBe(2555);
    expect(POLICY.githubImmutableReleases.publishAfterProdSmoke).toBe(true);
    expect(POLICY.githubImmutableReleases.owner).toContain('stage10');
  });

  it('rejects a policy with wrong classes or periods', () => {
    for (const [mutate, expected] of [
      [(p) => delete p.classes, /classes/],
      [(p) => delete p.classes.A, /classes\.A/],
      [(p) => (p.classes.A.minRetentionDays = 3), /minRetentionDays/],
      [(p) => (p.classes.A.maxRetentionDays = 60), /maxRetentionDays/],
      [(p) => (p.classes.A.defaultRetentionDays = 31), /defaultRetentionDays/],
      [(p) => (p.classes.B.githubRetentionDays = 30), /githubRetentionDays/],
      [(p) => (p.classes.B.archiveLeadDays = 90), /archiveLeadDays/],
      [(p) => (p.classes.B.archiveRetentionDays = 0), /archiveRetentionDays/],
      [(p) => (p.classes.C.store = 'github-artifact'), /s3-object-lock/],
      [(p) => (p.classes.C.retentionDays = 365), /minimumRetentionDays/],
      [(p) => (p.objectLock.mode = 'NONE'), /GOVERNANCE or COMPLIANCE/],
      [(p) => (p.objectLock.decision = ''), /decision/],
      [(p) => (p.github.classBPatterns = []), /classBPatterns/],
      [
        (p) => (p.githubImmutableReleases.publishAfterProdSmoke = false),
        /publishAfterProdSmoke/,
      ],
    ]) {
      const bad = clone(POLICY);
      mutate(bad);
      expect(validatePolicy(bad).join(' ')).toMatch(expected);
    }
    expect(validatePolicy(null).join(' ')).toMatch(/object/);
  });
});

describe('Object Lock mode decision and durations (task 1.2)', () => {
  it('records the default GOVERNANCE mode, 7-year retention, and open point', () => {
    expect(POLICY.objectLock.mode).toBe('GOVERNANCE');
    expect(POLICY.objectLock.retentionDays).toBe(2555);
    expect(POLICY.objectLock.allowedModes).toEqual([
      'GOVERNANCE',
      'COMPLIANCE',
    ]);
    expect(POLICY.objectLock.decision).toMatch(/GOVERNANCE/);
    expect(POLICY.objectLock.decision).toMatch(/COMPLIANCE/);
    expect(POLICY.objectLock.decision).toMatch(/auditor|cliente/);
    expect(POLICY.objectLock.costNote).toMatch(/version/i);
  });
});

describe('plan per class (task 1.4)', () => {
  it('plans the sample inventory: keep/expire A, archive/expire B, retain C', () => {
    const report = planRetention({
      inventory: SAMPLE,
      policy: POLICY,
      now: NOW,
    });
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.errors).toEqual([]);
    expect(report.violations).toEqual([]);
    expect(report.counts).toEqual({ A: 2, B: 2, C: 1 });
    expect(report.actionCounts).toEqual({
      keep: 1,
      expire: 2,
      archive: 1,
      retain: 1,
    });
    const byId = Object.fromEntries(
      report.actions.map((a) => [a.artifactId, a])
    );
    expect(byId['artifact:1001']).toMatchObject({ class: 'A', action: 'keep' });
    expect(byId['artifact:1002']).toMatchObject({
      class: 'A',
      action: 'expire',
    });
    expect(byId['artifact:2001']).toMatchObject({
      class: 'B',
      action: 'archive',
    });
    expect(
      byId['s3:class-b/2025/01/evidence-release-readiness-0.zip']
    ).toMatchObject({
      class: 'B',
      action: 'expire',
    });
    expect(byId['s3:audit-trail/2026/12/01/run/manifest.json']).toMatchObject({
      class: 'C',
      action: 'retain',
      objectLockMode: 'GOVERNANCE',
    });
    expect(report.policy.objectLock.mode).toBe('GOVERNANCE');
  });

  it('class A: keeps within 7-30 days, expires after, rejects bad retention/store', () => {
    const keep = planRetention({
      inventory: inventory([artifact()]),
      policy: POLICY,
      now: NOW,
    });
    expect(keep.verdict).toBe('PASS');
    expect(keep.actions[0].action).toBe('keep');

    for (const retentionDays of [7, 30]) {
      const outOfRange = planRetention({
        inventory: inventory([
          artifact({ createdAt: '2026-11-01T00:00:00Z', retentionDays }),
        ]),
        policy: POLICY,
        now: NOW,
      });
      expect(outOfRange.verdict).toBe('PASS');
      expect(outOfRange.actions[0].action).toBe('expire');
    }

    const invalidRetention = planRetention({
      inventory: inventory([artifact({ retentionDays: 31 })]),
      policy: POLICY,
      now: NOW,
    });
    expect(invalidRetention.verdict).toBe('FAIL');
    expect(invalidRetention.violations[0].type).toBe(
      'class-a-retention-out-of-range'
    );

    const wrongStore = planRetention({
      inventory: inventory([artifact({ store: 's3-archive' })]),
      policy: POLICY,
      now: NOW,
    });
    expect(wrongStore.verdict).toBe('FAIL');
    expect(wrongStore.violations[0].type).toBe('class-a-store-invalid');

    const expiredFlag = planRetention({
      inventory: inventory([artifact({ expired: true })]),
      policy: POLICY,
      now: NOW,
    });
    expect(expiredFlag.actions[0].action).toBe('expire');
  });

  it('class B: archives GitHub evidence before 90d and expires S3 archive after 365d', () => {
    const before = planRetention({
      inventory: inventory([
        artifact({
          class: 'B',
          name: 'evidence-release-readiness-1',
          createdAt: '2026-11-01T00:00:00Z',
        }),
      ]),
      policy: POLICY,
      now: NOW,
    });
    expect(before.actions[0].action).toBe('keep');
    expect(before.actions[0].dueAt).toBe('2027-01-23T00:00:00.000Z');

    const archive = planRetention({
      inventory: inventory([
        artifact({
          class: 'B',
          name: 'evidence-release-readiness-1',
          createdAt: '2026-09-25T00:00:00Z',
        }),
      ]),
      policy: POLICY,
      now: NOW,
    });
    expect(archive.actions[0].action).toBe('archive');

    const missed = planRetention({
      inventory: inventory([
        artifact({
          class: 'B',
          name: 'evidence-release-readiness-1',
          createdAt: '2026-01-01T00:00:00Z',
          expired: true,
        }),
      ]),
      policy: POLICY,
      now: NOW,
    });
    expect(missed.verdict).toBe('FAIL');
    expect(missed.violations[0].type).toBe('class-b-archive-missed');

    const archivedKeep = planRetention({
      inventory: inventory([
        artifact({
          class: 'B',
          store: 's3-archive',
          createdAt: '2026-06-01T00:00:00Z',
          archivedAt: '2026-06-10T00:00:00Z',
        }),
      ]),
      policy: POLICY,
      now: NOW,
    });
    expect(archivedKeep.actions[0].action).toBe('keep');
    expect(archivedKeep.actions[0].dueAt).toBe('2027-06-10T00:00:00.000Z');

    const missingArchivedAt = planRetention({
      inventory: inventory([
        artifact({
          class: 'B',
          store: 's3-archive',
          createdAt: '2026-06-01T00:00:00Z',
        }),
      ]),
      policy: POLICY,
      now: NOW,
    });
    expect(missingArchivedAt.verdict).toBe('FAIL');
    expect(missingArchivedAt.errors.join(' ')).toMatch(/archivedAt/);

    const wrongStore = planRetention({
      inventory: inventory([artifact({ class: 'B', store: 's3-object-lock' })]),
      policy: POLICY,
      now: NOW,
    });
    expect(wrongStore.verdict).toBe('FAIL');
    expect(wrongStore.violations[0].type).toBe('class-b-store-invalid');
  });

  it('class C: requires Object Lock, valid mode, and minimum 7-year retention', () => {
    const good = planRetention({
      inventory: inventory([
        artifact({
          class: 'C',
          store: 's3-object-lock',
          createdAt: '2026-12-01T00:00:00Z',
          objectLockMode: 'GOVERNANCE',
          retainUntil: '2033-12-15T00:00:00Z',
        }),
      ]),
      policy: POLICY,
      now: NOW,
    });
    expect(good.verdict).toBe('PASS');
    expect(good.actions[0].action).toBe('retain');

    for (const [overrides, type] of [
      [{ class: 'C', store: 'github-artifact' }, 'class-c-store-invalid'],
      [
        {
          class: 'C',
          store: 's3-object-lock',
          objectLockMode: null,
          retainUntil: '2033-12-15T00:00:00Z',
        },
        'class-c-lock-mode-missing-or-invalid',
      ],
      [
        {
          class: 'C',
          store: 's3-object-lock',
          objectLockMode: 'GOVERNANCE',
          retainUntil: null,
        },
        'class-c-retention-missing',
      ],
      [
        {
          class: 'C',
          store: 's3-object-lock',
          objectLockMode: 'GOVERNANCE',
          createdAt: '2026-12-01T00:00:00Z',
          retainUntil: '2027-01-01T00:00:00Z',
        },
        'class-c-retention-too-short',
      ],
    ]) {
      const result = planRetention({
        inventory: inventory([
          artifact({
            createdAt: '2026-12-01T00:00:00Z',
            objectLockMode: 'GOVERNANCE',
            retainUntil: '2033-12-15T00:00:00Z',
            ...overrides,
          }),
        ]),
        policy: POLICY,
        now: NOW,
      });
      expect(result.verdict).toBe('FAIL');
      expect(result.violations.map((v) => v.type)).toContain(type);
    }

    const expiredLock = planRetention({
      inventory: inventory([
        artifact({
          class: 'C',
          store: 's3-object-lock',
          createdAt: '2019-12-13T00:00:00Z',
          objectLockMode: 'GOVERNANCE',
          retainUntil: '2026-12-15T00:00:00Z',
        }),
      ]),
      policy: POLICY,
      now: NOW,
    });
    expect(expiredLock.verdict).toBe('PASS');
    expect(expiredLock.actions[0].action).toBe('expire');
    expect(expiredLock.actions[0].reason).toMatch(/manual approval/);

    const compliancePolicy = clone(POLICY);
    compliancePolicy.objectLock.mode = 'COMPLIANCE';
    compliancePolicy.classes.C.objectLockMode = 'COMPLIANCE';
    const weaker = planRetention({
      inventory: inventory([
        artifact({
          class: 'C',
          store: 's3-object-lock',
          createdAt: '2026-12-01T00:00:00Z',
          objectLockMode: 'GOVERNANCE',
          retainUntil: '2033-12-15T00:00:00Z',
        }),
      ]),
      policy: compliancePolicy,
      now: NOW,
    });
    expect(weaker.verdict).toBe('FAIL');
    expect(weaker.violations[0].type).toBe('class-c-mode-weaker-than-policy');
  });

  it('rejects malformed inventory, artifact fields, policy, and now', () => {
    for (const [inv, expected] of [
      [null, /inventory must be an object/],
      [{ artifacts: 'bad' }, /artifacts must be an array/],
      [inventory([null]), /must be an object/],
      [inventory([artifact({ id: '', name: '' })]), /must have an id/],
      [inventory([artifact({ class: 'D' })]), /class must be one of/],
      [inventory([artifact({ createdAt: 'bad' })]), /createdAt/],
      [inventory([artifact({ createdAt: '2027-01-01T00:00:00Z' })]), /future/],
      [inventory([artifact({ store: '' })]), /record store/],
      [inventory([artifact({ store: 'tape' })]), /store must be one of/],
    ]) {
      const report = planRetention({
        inventory: inv,
        policy: POLICY,
        now: NOW,
      });
      expect(report.verdict).toBe('FAIL');
      expect(report.errors.join(' ')).toMatch(expected);
    }
    expect(
      planRetention({ inventory: SAMPLE, policy: null, now: NOW }).verdict
    ).toBe('FAIL');
    expect(
      planRetention({ inventory: SAMPLE, policy: POLICY, now: 'bad' }).verdict
    ).toBe('FAIL');
  });
});

describe('inventory collection from GitHub artifacts and S3 class C', () => {
  it('classifies GitHub artifacts into A/B and excludes class C transport copies', () => {
    const built = buildInventory({
      policy: POLICY,
      githubArtifacts: [
        {
          id: 1,
          name: 'coverage-report',
          created_at: '2026-12-15T00:00:00Z',
          expired: false,
        },
        {
          id: 2,
          name: 'acceptance-record-99',
          created_at: '2026-12-10T00:00:00Z',
        },
        {
          id: 3,
          name: 'evidence-release-readiness-99',
          created_at: '2026-12-10T00:00:00Z',
        },
        {
          id: 4,
          name: 'evidence-audit-trail-99',
          created_at: '2026-12-10T00:00:00Z',
        },
        {
          id: 5,
          name: 'evidence-breach-99',
          created_at: '2026-12-10T00:00:00Z',
        },
      ],
      classCObjects: [
        {
          key: 'audit-trail/2026/12/20/run/manifest.json',
          lastModified: '2026-12-20T00:00:00Z',
          objectLockMode: 'GOVERNANCE',
          objectLockRetainUntilDate: 2033,
          size: 42,
        },
      ],
    });
    expect(built.ok).toBe(true);
    const arts = built.inventory.artifacts;
    expect(built.inventory.kind).toBe(INVENTORY_KIND);
    expect(arts).toHaveLength(4);
    expect(arts.filter((a) => a.class === 'A').map((a) => a.name)).toEqual([
      'coverage-report',
    ]);
    expect(
      arts
        .filter((a) => a.class === 'B')
        .map((a) => a.name)
        .sort()
    ).toEqual(['acceptance-record-99', 'evidence-release-readiness-99']);
    const c = arts.find((a) => a.class === 'C');
    expect(c).toMatchObject({
      id: 's3:audit-trail/2026/12/20/run/manifest.json',
      store: 's3-object-lock',
      objectLockMode: 'GOVERNANCE',
      sizeBytes: 42,
    });
    expect(c.retainUntil).toBe(2033);
  });

  it('rejects invalid collection input or policy', () => {
    expect(
      buildInventory({
        policy: POLICY,
        githubArtifacts: 'bad',
        classCObjects: [],
      }).ok
    ).toBe(false);
    expect(
      buildInventory({
        policy: POLICY,
        githubArtifacts: [],
        classCObjects: 'bad',
      }).ok
    ).toBe(false);
    expect(
      buildInventory({ policy: null, githubArtifacts: [], classCObjects: [] })
        .ok
    ).toBe(false);
  });
});

describe('CLI and evidence', () => {
  function runCli(args) {
    try {
      return {
        status: 0,
        stdout: execFileSync(process.execPath, [CLI, ...args], {
          cwd: ROOT,
          encoding: 'utf8',
        }),
      };
    } catch (error) {
      return {
        status: error.status,
        stdout: String(error.stdout || ''),
        stderr: String(error.stderr || ''),
      };
    }
  }

  it('plan writes the evidence report on the sample inventory', () => {
    const dir = tmpDir();
    const invPath = path.join(dir, 'inventory.json');
    fs.writeFileSync(invPath, JSON.stringify(SAMPLE));
    const out = path.join(dir, 'plan.json');
    const result = runCli([
      'plan',
      '--inventory',
      invPath,
      '--now',
      NOW.toISOString(),
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/PASS/);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(REPORT_KIND);
    expect(report.verdict).toBe('PASS');
    expect(report.generatedAt).toBe(NOW.toISOString());
    expect(report.actions).toHaveLength(5);
    expect(report.actionCounts).toEqual({
      keep: 1,
      expire: 2,
      archive: 1,
      retain: 1,
    });
  });

  it('plan exits 1 on FAIL and 2 on bad args/files', () => {
    const dir = tmpDir();
    const badPath = path.join(dir, 'bad.json');
    fs.writeFileSync(
      badPath,
      JSON.stringify(
        inventory([artifact({ class: 'C', store: 'github-artifact' })])
      )
    );
    expect(
      runCli(['plan', '--inventory', badPath, '--now', NOW.toISOString()])
        .status
    ).toBe(1);
    expect(runCli(['plan']).status).toBe(2);
    expect(
      runCli(['plan', '--inventory', path.join(dir, 'missing.json')]).status
    ).toBe(2);
    expect(
      runCli(['plan', '--inventory', badPath, '--now', 'bad']).status
    ).toBe(2);
    expect(
      runCli([
        'plan',
        '--inventory',
        badPath,
        '--policy',
        path.join(dir, 'missing.json'),
      ]).status
    ).toBe(2);
    expect(runCli(['unknown']).status).toBe(2);
  });

  it('collect builds an inventory file from raw GitHub and class C JSON', () => {
    const dir = tmpDir();
    const ghPath = path.join(dir, 'github.json');
    const cPath = path.join(dir, 'class-c.json');
    const out = path.join(dir, 'inventory.json');
    fs.writeFileSync(
      ghPath,
      JSON.stringify([
        { id: 10, name: 'coverage', created_at: '2026-12-15T00:00:00Z' },
        {
          id: 11,
          name: 'evidence-release-readiness-1',
          created_at: '2026-12-15T00:00:00Z',
        },
      ])
    );
    fs.writeFileSync(cPath, '[]');
    const result = runCli([
      'collect',
      '--github-artifacts',
      ghPath,
      '--class-c-objects',
      cPath,
      '--out',
      out,
    ]);
    expect(result.status).toBe(0);
    const inv = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(inv.kind).toBe(INVENTORY_KIND);
    expect(inv.artifacts).toHaveLength(2);
    expect(inv.artifacts.map((a) => a.class).sort()).toEqual(['A', 'B']);
    expect(runCli(['collect']).status).toBe(2);
    expect(runCli(['collect', '--github-artifacts', ghPath]).status).toBe(2);
  });

  it('policy command validates the declaration', () => {
    const dir = tmpDir();
    const out = path.join(dir, 'policy.json');
    let result = runCli(['policy', '--out', out]);
    expect(result.status).toBe(0);
    const report = JSON.parse(fs.readFileSync(out, 'utf8'));
    expect(report.kind).toBe(POLICY_REPORT_KIND);
    expect(report.verdict).toBe('PASS');

    const bad = clone(POLICY);
    bad.objectLock.mode = 'NONE';
    const badPath = path.join(dir, 'bad-policy.json');
    fs.writeFileSync(badPath, JSON.stringify(bad));
    result = runCli(['policy', '--policy', badPath, '--out', out]);
    expect(result.status).toBe(1);
    expect(JSON.parse(fs.readFileSync(out, 'utf8')).verdict).toBe('FAIL');
  });
});

describe('S3 Object Lock bucket Terraform (task 1.3)', () => {
  it('creates class C Object Lock bucket with versioning, lock config, and hardening', () => {
    expect(MODULE_MAIN).toMatch(
      /resource "aws_s3_bucket" "class_c"[\s\S]*?object_lock_enabled\s*=\s*true/
    );
    expect(MODULE_MAIN).toMatch(/force_destroy\s*=\s*false/);
    expect(MODULE_MAIN).toMatch(
      /resource "aws_s3_bucket_versioning" "class_c"/
    );
    expect(MODULE_MAIN).toMatch(
      /resource "aws_s3_bucket_object_lock_configuration" "class_c"/
    );
    expect(MODULE_MAIN).toMatch(
      /default_retention\s*{[\s\S]*?mode\s*=\s*var\.object_lock_mode/
    );
    expect(MODULE_MAIN).toMatch(
      /default_retention\s*{[\s\S]*?days\s*=\s*var\.class_c_retention_days/
    );
    expect(MODULE_MAIN).toMatch(
      /resource "aws_s3_bucket_public_access_block" "class_c"/
    );
    expect(MODULE_MAIN).toMatch(/block_public_acls\s*=\s*true/);
    expect(MODULE_MAIN).toMatch(/ignore_public_acls\s*=\s*true/);
    expect(MODULE_MAIN).toMatch(/restrict_public_buckets\s*=\s*true/);
    expect(MODULE_MAIN).toMatch(/object_ownership\s*=\s*"BucketOwnerEnforced"/);
    expect(MODULE_MAIN).toMatch(/sse_algorithm\s*=\s*"AES256"/);
  });

  it('creates class B archive bucket with lifecycle expiration', () => {
    expect(MODULE_MAIN).toMatch(/resource "aws_s3_bucket" "class_b"/);
    expect(MODULE_MAIN).toMatch(
      /resource "aws_s3_bucket_lifecycle_configuration" "class_b"/
    );
    expect(MODULE_MAIN).toMatch(
      /expiration\s*{[\s\S]*?days\s*=\s*var\.class_b_archive_retention_days/
    );
    expect(MODULE_MAIN).toMatch(/noncurrent_version_expiration/);
  });

  it('declares variables and wires the module in staging', () => {
    expect(MODULE_VARS).toMatch(
      /variable "object_lock_mode"[\s\S]*?default\s*=\s*"GOVERNANCE"/
    );
    expect(MODULE_VARS).toMatch(
      /contains\(\["GOVERNANCE", "COMPLIANCE"\], var\.object_lock_mode\)/
    );
    expect(MODULE_VARS).toMatch(
      /variable "class_c_retention_days"[\s\S]*?default\s*=\s*2555/
    );
    expect(MODULE_VARS).toMatch(
      /variable "class_b_archive_retention_days"[\s\S]*?default\s*=\s*365/
    );
    expect(STAGING_MAIN).toMatch(/module "evidence_retention"/);
    expect(STAGING_MAIN).toMatch(
      /source\s*=\s*"\.\.\/\.\.\/modules\/evidence-retention"/
    );
    expect(STAGING_MAIN).toMatch(
      /object_lock_mode\s*=\s*var\.evidence_object_lock_mode/
    );
    expect(STAGING_VARS).toMatch(
      /variable "evidence_object_lock_mode"[\s\S]*?default\s*=\s*"GOVERNANCE"/
    );
    expect(STAGING_VARS).toMatch(
      /variable "evidence_class_c_retention_days"[\s\S]*?default\s*=\s*2555/
    );
    expect(STAGING_VARS).toMatch(
      /variable "evidence_class_b_archive_retention_days"[\s\S]*?default\s*=\s*365/
    );
  });
});

describe('workflow wiring (task 1.4)', () => {
  it('runs daily with dispatch input and the enable gate', () => {
    expect(WORKFLOW.on.schedule[0].cron).toBe('0 4 * * *');
    expect(Object.keys(WORKFLOW.on)).toContain('workflow_dispatch');
    expect(
      WORKFLOW.on.workflow_dispatch.inputs.confirm_class_c_expire.default
    ).toBe(false);
    expect(
      WORKFLOW.on.workflow_dispatch.inputs.confirm_class_c_expire.type
    ).toBe('boolean');
    const job = WORKFLOW.jobs['evidence-retention'];
    expect(job).toBeTruthy();
    expect(job.if).toBe("vars.EVIDENCE_RETENTION_ENABLED == 'true'");
    expect(job.permissions).toMatchObject({
      contents: 'read',
      actions: 'write',
      'id-token': 'write',
    });
  });

  it('collects, plans, executes class A/B actions, gates class C expiry, uploads evidence', () => {
    const job = WORKFLOW.jobs['evidence-retention'];
    const steps = job.steps;
    expect(
      steps.some((s) =>
        s.uses?.startsWith('aws-actions/configure-aws-credentials@')
      )
    ).toBe(true);
    const runText = steps.map((s) => String(s.run || '')).join('\n');
    expect(runText).toMatch(/gh api --paginate .*actions\/artifacts/);
    expect(runText).toMatch(/aws s3api list-objects-v2/);
    expect(runText).toMatch(/aws s3api head-object/);
    expect(runText).toMatch(/ObjectLockMode/);
    expect(runText).toMatch(/ObjectLockRetainUntilDate/);
    expect(runText).toMatch(/evidence-retention\.mjs collect/);
    expect(runText).toMatch(/evidence-retention\.mjs plan/);
    expect(runText).toMatch(/gh api -X DELETE/);
    expect(runText).toMatch(/aws s3 cp .*--sse AES256/);
    expect(runText).toMatch(/aws s3api delete-object/);
    expect(runText).toMatch(/CONFIRM_CLASS_C_EXPIRE/);
    expect(runText).toMatch(/Class C expire omitido/);
    expect(
      steps.some(
        (s) =>
          s.uses?.startsWith('actions/upload-artifact@') &&
          String(s.with?.name || '').includes(
            'evidence-evidence-retention-${{ github.run_id }}'
          ) &&
          s.if === 'always()'
      )
    ).toBe(true);
    expect(WORKFLOW_TEXT).not.toMatch(/create-bucket/);
  });
});

describe('documentation and scope', () => {
  it('documents classes, Object Lock decision, bucket, jobs, and immutable releases', () => {
    const doc = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'stage11-evidence-retention.md'),
      'utf8'
    );
    expect(doc).toMatch(/Class A|Clase A/);
    expect(doc).toMatch(/Class B|Clase B/);
    expect(doc).toMatch(/Class C|Clase C/);
    expect(doc).toMatch(/7.{0,10}30/);
    expect(doc).toMatch(/90/);
    expect(doc).toMatch(/365/);
    expect(doc).toMatch(/2555/);
    expect(doc).toMatch(/Object Lock/);
    expect(doc).toMatch(/GOVERNANCE/);
    expect(doc).toMatch(/COMPLIANCE/);
    expect(doc).toMatch(/publish-after-smoke|despu[eé]s del smoke/i);
    expect(doc).toMatch(/immutable release/i);
    expect(doc).toMatch(/excluded|excluido/i);
  });

  it('marks the pipeline box exists and stays out of deploy.yml', () => {
    const pipeline = fs.readFileSync(
      path.join(ROOT, 'docs', 'ci-cd', 'ci-cd-pipeline-empresarial.md'),
      'utf8'
    );
    expect(pipeline).toMatch(
      /cd-stage11-evidence-retention \[BLOCKING\] \(exists\)/
    );
    const deploy = fs.readFileSync(
      path.join(ROOT, '.github', 'workflows', 'deploy.yml'),
      'utf8'
    );
    expect(deploy).not.toMatch(/evidence-retention/);
    const tasks = fs.readFileSync(
      path.join(
        ROOT,
        'openspec',
        'changes',
        'cd-stage11-evidence-retention',
        'tasks.md'
      ),
      'utf8'
    );
    for (const id of ['1.1', '1.2', '1.3', '1.4', '2.1', '2.2', '2.3']) {
      expect(tasks).toMatch(
        new RegExp(`^- \\[x\\] ${id.replace('.', '\\.')}`, 'm')
      );
    }
  });
});
