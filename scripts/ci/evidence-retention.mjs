#!/usr/bin/env node

// ============================================================================
// evidence-retention.mjs — Evidence retention policy (Stage 11).
// Change `cd-stage11-evidence-retention` (BLOCKING compliance; separate
// workflow, excluded from Stage 11 aggregators).
// ============================================================================
// Clases:
//   A: artifacts de CI (7-30 dias) -> expiran en GitHub artifacts
//   B: evidencia de release (90 dias GitHub -> archivo S3 clase B, 365 dias)
//   C: evidencia de compliance/auditoria -> S3 Object Lock (GOVERNANCE por
//      defecto o COMPLIANCE; retencion 2555 dias = 7 anos)
//
// Subcomandos:
//   plan --inventory <json> [--policy config/evidence-retention.json] \
//        [--now ISO] [--out stage11-reports/evidence-retention-plan.json]
//   collect --github-artifacts <json> --class-c-objects <json> \
//        [--policy ...] [--out inventory.json]
//   policy [--policy ...] [--out ...]
//
// Exit: 0 PASS; 1 FAIL (plan/policy); 2 uso/lectura/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';

export const REPORT_KIND = 'stage11-evidence-retention';
export const POLICY_REPORT_KIND = 'stage11-evidence-retention-policy';
export const INVENTORY_KIND = 'stage11-evidence-retention-inventory';
export const DEFAULT_POLICY_PATH = 'config/evidence-retention.json';
export const DEFAULT_OUT_PATH = 'stage11-reports/evidence-retention-plan.json';
export const CLASSES = ['A', 'B', 'C'];
export const STORES = ['github-artifact', 's3-archive', 's3-object-lock'];
export const LOCK_MODES = ['GOVERNANCE', 'COMPLIANCE'];

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      args[token.slice(2)] = value;
      i += 1;
    } else {
      args[token.slice(2)] = true;
    }
  }
  return args;
}

function parseDate(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value !== 'string' || value.trim() === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function round2(value) {
  return Math.round(value * 100) / 100;
}

function addDays(date, days) {
  return new Date(date.getTime() + days * 86_400_000);
}

function isPositiveNumber(value) {
  return Number.isFinite(value) && value > 0;
}

function matchesAny(value, patterns) {
  return patterns.some((pattern) => {
    try {
      return new RegExp(pattern).test(value);
    } catch {
      return false;
    }
  });
}

export function validatePolicy(policy) {
  const errors = [];
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
    return ['policy must be an object'];
  }
  if (!policy.classes || typeof policy.classes !== 'object') {
    errors.push('policy.classes must be an object');
    return errors;
  }
  for (const key of CLASSES) {
    if (!policy.classes[key]) errors.push(`policy.classes.${key} is required`);
  }
  const A = policy.classes.A;
  if (A) {
    if (A.store !== 'github-artifact')
      errors.push('class A store must be github-artifact');
    if (!isPositiveNumber(A.minRetentionDays) || A.minRetentionDays < 7) {
      errors.push('class A minRetentionDays must be >= 7');
    }
    if (!isPositiveNumber(A.maxRetentionDays) || A.maxRetentionDays > 30) {
      errors.push('class A maxRetentionDays must be <= 30');
    }
    if (
      isPositiveNumber(A.minRetentionDays) &&
      isPositiveNumber(A.maxRetentionDays) &&
      A.minRetentionDays > A.maxRetentionDays
    ) {
      errors.push('class A minRetentionDays must be <= maxRetentionDays');
    }
    if (
      !isPositiveNumber(A.defaultRetentionDays) ||
      A.defaultRetentionDays < A.minRetentionDays ||
      A.defaultRetentionDays > A.maxRetentionDays
    ) {
      errors.push('class A defaultRetentionDays must be within 7-30');
    }
  }
  const B = policy.classes.B;
  if (B) {
    if (B.store !== 's3-archive')
      errors.push('class B store must be s3-archive');
    if (B.githubRetentionDays !== 90) {
      errors.push('class B githubRetentionDays must be 90');
    }
    if (
      !isPositiveNumber(B.archiveLeadDays) ||
      B.archiveLeadDays >= B.githubRetentionDays
    ) {
      errors.push(
        'class B archiveLeadDays must be > 0 and < githubRetentionDays'
      );
    }
    if (!isPositiveNumber(B.archiveRetentionDays)) {
      errors.push('class B archiveRetentionDays must be > 0');
    }
  }
  const C = policy.classes.C;
  if (C) {
    if (C.store !== 's3-object-lock') {
      errors.push('class C store must be s3-object-lock');
    }
    if (!isPositiveNumber(C.minimumRetentionDays)) {
      errors.push('class C minimumRetentionDays must be > 0');
    }
    if (
      !isPositiveNumber(C.retentionDays) ||
      C.retentionDays < C.minimumRetentionDays
    ) {
      errors.push('class C retentionDays must be >= minimumRetentionDays');
    }
    if (!LOCK_MODES.includes(C.objectLockMode)) {
      errors.push('class C objectLockMode must be GOVERNANCE or COMPLIANCE');
    }
  }
  const lock = policy.objectLock;
  if (!lock || typeof lock !== 'object') {
    errors.push('policy.objectLock is required');
  } else {
    if (!LOCK_MODES.includes(lock.mode)) {
      errors.push('policy.objectLock.mode must be GOVERNANCE or COMPLIANCE');
    }
    if (!isPositiveNumber(lock.retentionDays)) {
      errors.push('policy.objectLock.retentionDays must be > 0');
    }
    if (
      !Array.isArray(lock.allowedModes) ||
      !lock.allowedModes.every((m) => LOCK_MODES.includes(m))
    ) {
      errors.push(
        'policy.objectLock.allowedModes must list GOVERNANCE and/or COMPLIANCE'
      );
    }
    if (typeof lock.decision !== 'string' || lock.decision.trim() === '') {
      errors.push('policy.objectLock.decision must document the mode decision');
    }
    if (
      C &&
      isPositiveNumber(C.minimumRetentionDays) &&
      isPositiveNumber(lock.retentionDays) &&
      lock.retentionDays < C.minimumRetentionDays
    ) {
      errors.push(
        'policy.objectLock.retentionDays must be >= class C minimumRetentionDays'
      );
    }
  }
  const github = policy.github;
  if (!github || typeof github !== 'object') {
    errors.push('policy.github is required');
  } else {
    for (const field of ['classBPatterns', 'classCTransportPatterns']) {
      if (!Array.isArray(github[field]) || github[field].length === 0) {
        errors.push(`policy.github.${field} must be a non-empty array`);
      } else if (github[field].some((pattern) => typeof pattern !== 'string')) {
        errors.push(`policy.github.${field} must contain regex strings`);
      }
    }
  }
  const releases = policy.githubImmutableReleases;
  if (!releases || typeof releases !== 'object') {
    errors.push('policy.githubImmutableReleases is required');
  } else if (releases.publishAfterProdSmoke !== true) {
    errors.push(
      'policy.githubImmutableReleases.publishAfterProdSmoke must be true'
    );
  }
  return errors;
}

function statusForArtifact({ artifact, index, policy, nowDate }) {
  const errors = [];
  const violations = [];
  const label = `artifacts[${index}]`;
  if (!artifact || typeof artifact !== 'object' || Array.isArray(artifact)) {
    return {
      errors: [`${label} must be an object`],
      violations: [],
      action: null,
    };
  }
  const id =
    typeof artifact.id === 'string' && artifact.id.trim() !== ''
      ? artifact.id
      : typeof artifact.name === 'string' && artifact.name.trim() !== ''
        ? artifact.name
        : '';
  if (id === '') {
    errors.push(`${label} must have an id`);
  }
  const name = typeof artifact.name === 'string' ? artifact.name : id;
  const cls = artifact.class;
  if (!CLASSES.includes(cls)) {
    errors.push(`${label} class must be one of ${CLASSES.join(', ')}`);
  }
  const createdAt = parseDate(artifact.createdAt);
  if (!createdAt) {
    errors.push(`${label} (${id || '?'}) has an invalid createdAt`);
  } else if (createdAt.getTime() > nowDate.getTime()) {
    errors.push(`${label} (${id || '?'}) createdAt cannot be in the future`);
  }
  const store = artifact.store;
  if (typeof store !== 'string' || store.trim() === '') {
    errors.push(`${label} (${id || '?'}) must record store`);
  } else if (!STORES.includes(store)) {
    errors.push(
      `${label} (${id || '?'}) store must be one of ${STORES.join(', ')}`
    );
  }
  if (errors.length > 0) {
    return { errors, violations, action: null };
  }

  let action = null;
  if (cls === 'A') {
    if (store !== 'github-artifact') {
      violations.push({
        type: 'class-a-store-invalid',
        artifactId: id,
        store,
        message: 'class A CI artifacts must stay in GitHub artifacts',
      });
    } else {
      const retentionDays =
        artifact.retentionDays ?? policy.classes.A.defaultRetentionDays;
      if (
        !isPositiveNumber(retentionDays) ||
        retentionDays < policy.classes.A.minRetentionDays ||
        retentionDays > policy.classes.A.maxRetentionDays
      ) {
        violations.push({
          type: 'class-a-retention-out-of-range',
          artifactId: id,
          retentionDays,
          min: policy.classes.A.minRetentionDays,
          max: policy.classes.A.maxRetentionDays,
        });
      } else {
        const dueAt = addDays(createdAt, retentionDays);
        const ageDays = round2(
          (nowDate.getTime() - createdAt.getTime()) / 86_400_000
        );
        if (artifact.expired === true || ageDays >= retentionDays) {
          action = {
            artifactId: id,
            sourceId: artifact.sourceId ?? null,
            name,
            class: 'A',
            action: 'expire',
            reason: artifact.expired
              ? 'GitHub artifact already expired'
              : `class A retention (${retentionDays} days) reached`,
            dueAt: dueAt.toISOString(),
            ageDays,
          };
        } else {
          action = {
            artifactId: id,
            sourceId: artifact.sourceId ?? null,
            name,
            class: 'A',
            action: 'keep',
            reason: 'within class A retention window',
            dueAt: dueAt.toISOString(),
            ageDays,
          };
        }
      }
    }
  } else if (cls === 'B') {
    if (store === 'github-artifact') {
      if (artifact.expired === true) {
        violations.push({
          type: 'class-b-archive-missed',
          artifactId: id,
          message:
            'class B GitHub artifact expired before archival to s3-archive',
        });
      }
      const ageDays = round2(
        (nowDate.getTime() - createdAt.getTime()) / 86_400_000
      );
      const archiveAfterDays =
        policy.classes.B.githubRetentionDays - policy.classes.B.archiveLeadDays;
      const dueAt = addDays(createdAt, archiveAfterDays);
      if (ageDays >= archiveAfterDays) {
        action = {
          artifactId: id,
          sourceId: artifact.sourceId ?? null,
          name,
          class: 'B',
          action: 'archive',
          reason: `class B GitHub artifact aged >= ${archiveAfterDays} days (90d - ${policy.classes.B.archiveLeadDays}d lead): archive to s3-archive and expire GitHub artifact`,
          dueAt: dueAt.toISOString(),
          ageDays,
        };
      } else {
        action = {
          artifactId: id,
          sourceId: artifact.sourceId ?? null,
          name,
          class: 'B',
          action: 'keep',
          reason: 'within GitHub retention window',
          dueAt: dueAt.toISOString(),
          ageDays,
        };
      }
    } else if (store === 's3-archive') {
      const archivedAt = parseDate(artifact.archivedAt);
      if (!archivedAt) {
        errors.push(
          `${label} (${id}) s3-archive artifact must have a valid archivedAt`
        );
      } else if (archivedAt.getTime() > nowDate.getTime()) {
        errors.push(`${label} (${id}) archivedAt cannot be in the future`);
      } else if (archivedAt.getTime() < createdAt.getTime()) {
        errors.push(`${label} (${id}) archivedAt cannot be before createdAt`);
      } else {
        const expiresAt = addDays(
          archivedAt,
          policy.classes.B.archiveRetentionDays
        );
        const ageDays = round2(
          (nowDate.getTime() - archivedAt.getTime()) / 86_400_000
        );
        if (nowDate.getTime() >= expiresAt.getTime()) {
          action = {
            artifactId: id,
            sourceId: artifact.sourceId ?? null,
            name,
            class: 'B',
            action: 'expire',
            reason: `class B archive retention (${policy.classes.B.archiveRetentionDays} days) reached`,
            dueAt: expiresAt.toISOString(),
            ageDays,
          };
        } else {
          action = {
            artifactId: id,
            sourceId: artifact.sourceId ?? null,
            name,
            class: 'B',
            action: 'keep',
            reason: 'within class B archive retention window',
            dueAt: expiresAt.toISOString(),
            ageDays,
          };
        }
      }
    } else {
      violations.push({
        type: 'class-b-store-invalid',
        artifactId: id,
        store,
        message: 'class B evidence must be in github-artifact or s3-archive',
      });
    }
  } else if (cls === 'C') {
    if (store !== 's3-object-lock') {
      violations.push({
        type: 'class-c-store-invalid',
        artifactId: id,
        store,
        message: 'class C evidence must be stored in S3 Object Lock',
      });
    } else {
      const mode = artifact.objectLockMode;
      if (!LOCK_MODES.includes(mode)) {
        violations.push({
          type: 'class-c-lock-mode-missing-or-invalid',
          artifactId: id,
          objectLockMode: mode ?? null,
        });
      } else if (
        policy.objectLock.mode === 'COMPLIANCE' &&
        mode !== 'COMPLIANCE'
      ) {
        violations.push({
          type: 'class-c-mode-weaker-than-policy',
          artifactId: id,
          objectLockMode: mode,
          policyMode: policy.objectLock.mode,
        });
      }
      const retainUntil = parseDate(artifact.retainUntil);
      if (!retainUntil) {
        violations.push({
          type: 'class-c-retention-missing',
          artifactId: id,
          message: 'class C object must have a valid Object Lock retainUntil',
        });
      } else {
        const minimumUntil = addDays(
          createdAt,
          policy.classes.C.minimumRetentionDays
        );
        if (retainUntil.getTime() < minimumUntil.getTime()) {
          violations.push({
            type: 'class-c-retention-too-short',
            artifactId: id,
            retainUntil: retainUntil.toISOString(),
            minimumUntil: minimumUntil.toISOString(),
            minimumRetentionDays: policy.classes.C.minimumRetentionDays,
          });
        }
        const ageDays = round2(
          (nowDate.getTime() - createdAt.getTime()) / 86_400_000
        );
        if (retainUntil.getTime() > nowDate.getTime()) {
          action = {
            artifactId: id,
            sourceId: artifact.sourceId ?? null,
            name,
            class: 'C',
            action: 'retain',
            reason: `immutable Object Lock (${mode ?? 'unknown'}) until ${retainUntil.toISOString()}`,
            dueAt: retainUntil.toISOString(),
            ageDays,
            objectLockMode: mode ?? null,
          };
        } else {
          action = {
            artifactId: id,
            sourceId: artifact.sourceId ?? null,
            name,
            class: 'C',
            action: 'expire',
            reason:
              'Object Lock retention elapsed; eligible for disposition (manual approval for class C)',
            dueAt: retainUntil.toISOString(),
            ageDays,
            objectLockMode: mode ?? null,
          };
        }
      }
    }
  }
  return { errors, violations, action };
}

export function planRetention({ inventory, policy, now = new Date() } = {}) {
  const errors = [];
  const violations = [];
  const actions = [];
  const nowDate = now instanceof Date ? now : parseDate(now);
  const policyErrors = validatePolicy(policy);
  if (policyErrors.length > 0) {
    return {
      kind: REPORT_KIND,
      generatedAt: null,
      verdict: 'FAIL',
      actions: [],
      violations: [],
      errors: policyErrors,
      counts: { A: 0, B: 0, C: 0 },
      actionCounts: { keep: 0, expire: 0, archive: 0, retain: 0 },
      policy: null,
    };
  }
  if (!nowDate) {
    return {
      kind: REPORT_KIND,
      generatedAt: null,
      verdict: 'FAIL',
      actions: [],
      violations: [],
      errors: ['now must be a valid date'],
      counts: { A: 0, B: 0, C: 0 },
      actionCounts: { keep: 0, expire: 0, archive: 0, retain: 0 },
      policy: null,
    };
  }
  if (!inventory || typeof inventory !== 'object' || Array.isArray(inventory)) {
    return {
      kind: REPORT_KIND,
      generatedAt: nowDate.toISOString(),
      verdict: 'FAIL',
      actions: [],
      violations: [],
      errors: ['inventory must be an object'],
      counts: { A: 0, B: 0, C: 0 },
      actionCounts: { keep: 0, expire: 0, archive: 0, retain: 0 },
      policy: null,
    };
  }
  if (!Array.isArray(inventory.artifacts)) {
    return {
      kind: REPORT_KIND,
      generatedAt: nowDate.toISOString(),
      verdict: 'FAIL',
      actions: [],
      violations: [],
      errors: ['inventory.artifacts must be an array'],
      counts: { A: 0, B: 0, C: 0 },
      actionCounts: { keep: 0, expire: 0, archive: 0, retain: 0 },
      policy: null,
    };
  }
  const counts = { A: 0, B: 0, C: 0 };
  const actionCounts = { keep: 0, expire: 0, archive: 0, retain: 0 };
  inventory.artifacts.forEach((artifact, index) => {
    const result = statusForArtifact({ artifact, index, policy, nowDate });
    errors.push(...result.errors);
    violations.push(...result.violations);
    if (artifact && CLASSES.includes(artifact.class) && !result.errors.length) {
      counts[artifact.class] += 1;
    }
    if (result.action) {
      actions.push(result.action);
      actionCounts[result.action.action] =
        (actionCounts[result.action.action] ?? 0) + 1;
    }
  });
  const verdict = errors.length > 0 || violations.length > 0 ? 'FAIL' : 'PASS';
  return {
    kind: REPORT_KIND,
    generatedAt: nowDate.toISOString(),
    environment: inventory.environment ?? null,
    verdict,
    actions,
    violations,
    errors,
    counts,
    actionCounts,
    policy: {
      classes: policy.classes,
      objectLock: policy.objectLock,
      githubImmutableReleases: policy.githubImmutableReleases,
    },
  };
}

export function buildInventory({
  githubArtifacts = [],
  classCObjects = [],
  policy,
} = {}) {
  const errors = validatePolicy(policy);
  if (errors.length > 0) return { ok: false, errors, inventory: null };
  if (!Array.isArray(githubArtifacts)) {
    return {
      ok: false,
      errors: ['githubArtifacts must be an array'],
      inventory: null,
    };
  }
  if (!Array.isArray(classCObjects)) {
    return {
      ok: false,
      errors: ['classCObjects must be an array'],
      inventory: null,
    };
  }
  const artifacts = [];
  for (const raw of githubArtifacts) {
    if (!raw || typeof raw !== 'object') continue;
    const name = String(raw.name ?? '');
    if (matchesAny(name, policy.github.classCTransportPatterns)) {
      // Copia de transporte de clase C: la copia durable vive en S3 Object Lock.
      continue;
    }
    const id = String(raw.id ?? raw.artifactId ?? '');
    if (id === '') continue;
    const isClassB = matchesAny(name, policy.github.classBPatterns);
    const createdAt = raw.created_at ?? raw.createdAt;
    if (isClassB) {
      artifacts.push({
        id: `artifact:${id}`,
        sourceId: id,
        name,
        class: 'B',
        store: 'github-artifact',
        createdAt,
        expiresAt: raw.expires_at ?? raw.expiresAt ?? null,
        sizeBytes: raw.size_in_bytes ?? raw.sizeBytes ?? null,
        expired: raw.expired === true,
      });
    } else {
      artifacts.push({
        id: `artifact:${id}`,
        sourceId: id,
        name,
        class: 'A',
        store: 'github-artifact',
        createdAt,
        expiresAt: raw.expires_at ?? raw.expiresAt ?? null,
        sizeBytes: raw.size_in_bytes ?? raw.sizeBytes ?? null,
        expired: raw.expired === true,
        retentionDays: policy.classes.A.defaultRetentionDays,
      });
    }
  }
  for (const raw of classCObjects) {
    if (!raw || typeof raw !== 'object') continue;
    const key = String(raw.key ?? '');
    if (key === '') continue;
    artifacts.push({
      id: `s3:${key}`,
      name: key,
      class: 'C',
      store: 's3-object-lock',
      createdAt: raw.lastModified ?? raw.createdAt ?? null,
      objectLockMode: raw.objectLockMode ?? null,
      retainUntil: raw.objectLockRetainUntilDate ?? raw.retainUntil ?? null,
      sizeBytes: raw.size ?? raw.sizeBytes ?? null,
    });
  }
  return {
    ok: true,
    errors: [],
    inventory: {
      kind: INVENTORY_KIND,
      environment: null,
      artifacts,
    },
  };
}

function readJson(filePath, label) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read ${label} ${filePath}: ${error.message}`);
  }
}

function writeReport(outPath, report) {
  if (!outPath) return;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
}

function main(argv) {
  const [subcommand, ...rest] = argv;
  const args = parseArgs(rest);
  const policyPath = args.policy || DEFAULT_POLICY_PATH;
  const nowDate = args.now ? parseDate(args.now) : new Date();
  if (args.now && !nowDate) {
    console.error(`Invalid --now value: ${args.now}`);
    return 2;
  }
  let policy;
  try {
    policy = readJson(policyPath, 'policy');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  if (subcommand === 'policy') {
    const policyErrors = validatePolicy(policy);
    const report = {
      kind: POLICY_REPORT_KIND,
      generatedAt: nowDate.toISOString(),
      verdict: policyErrors.length === 0 ? 'PASS' : 'FAIL',
      errors: policyErrors,
      classes: policy?.classes ?? null,
      objectLock: policy?.objectLock ?? null,
    };
    try {
      writeReport(args.out, report);
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    console.log(
      `Evidence retention policy ${report.verdict} (${policyErrors.length} error(s))`
    );
    return report.verdict === 'PASS' ? 0 : 1;
  }
  if (subcommand === 'collect') {
    if (
      !args['github-artifacts'] ||
      args['github-artifacts'] === true ||
      !args['class-c-objects'] ||
      args['class-c-objects'] === true
    ) {
      console.error(
        'Usage: evidence-retention.mjs collect --github-artifacts <json> --class-c-objects <json> [--out inventory.json]'
      );
      return 2;
    }
    let githubArtifacts;
    let classCObjects;
    try {
      githubArtifacts = readJson(args['github-artifacts'], 'github artifacts');
      classCObjects = readJson(args['class-c-objects'], 'class C objects');
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    const built = buildInventory({ githubArtifacts, classCObjects, policy });
    if (!built.ok) {
      console.error(built.errors.join('; '));
      return 2;
    }
    try {
      writeReport(args.out, {
        ...built.inventory,
        generatedAt: nowDate.toISOString(),
      });
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    console.log(
      `Evidence retention inventory: ${built.inventory.artifacts.length} artifact(s)`
    );
    return 0;
  }
  if (subcommand === 'plan') {
    if (!args.inventory || args.inventory === true) {
      console.error(
        'Usage: evidence-retention.mjs plan --inventory <json> [--policy ...] [--now ISO] [--out ...]'
      );
      return 2;
    }
    let inventory;
    try {
      inventory = readJson(args.inventory, 'inventory');
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    const report = planRetention({ inventory, policy, now: nowDate });
    try {
      writeReport(args.out || DEFAULT_OUT_PATH, report);
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    console.log(
      `Evidence retention plan ${report.verdict} (${report.actions.length} action(s), ${report.violations.length} violation(s), ${report.errors.length} error(s))`
    );
    return report.verdict === 'PASS' ? 0 : 1;
  }
  console.error(
    'Usage: evidence-retention.mjs <plan|collect|policy> [options]'
  );
  return 2;
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  const urlPath = new URL(import.meta.url).pathname.replace(
    /^\/([A-Za-z]:)/,
    '$1'
  );
  return path.resolve(process.argv[1]) === path.resolve(urlPath);
})();

if (isDirectRun) {
  process.exitCode = main(process.argv.slice(2));
}
