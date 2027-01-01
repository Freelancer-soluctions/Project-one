#!/usr/bin/env node

// ============================================================================
// audit-trail-export.mjs — Audit trail export to immutable storage (Stage 11).
// Change `cd-stage11-audit-trail-export`.
// ============================================================================
// Exporta la evidencia de auditoría mediante polling REST de GitHub (sin
// streaming en Free/Team) y un input de evidencia local:
//   - Actions runs + logs (API de GitHub, disponible en Free/Team)
//   - audit log de GitHub (solo Enterprise; en Free/Team queda como gap
//     documentado: sin API/Git events, sin streaming, Git events 7 días)
//   - git history, approvals/waivers, deployment events, incidents y copia
//     de CloudTrail (desde el input de evidencia; si faltan, se registra gap)
//
// Cada export escribe un manifiesto SHA-256 por archivo (`manifest.json`) y
// un plan de subida a S3 Object Lock (bucket de `cd-stage11-evidence-retention`;
// este change NO crea el bucket). La subida se ejecuta con `--upload` usando
// `aws s3api put-object --object-lock-mode ... --object-lock-retain-until-date`.
//
// Uso:
//   node scripts/ci/audit-trail-export.mjs --evidence evidence.json \
//     [--out-dir audit-trail/export] [--out audit-trail/audit-trail-report.json]
//   node scripts/ci/audit-trail-export.mjs --github --repo owner/repo \
//     --token "$GH_TOKEN" --org owner [--enterprise] \
//     --bucket my-bucket --prefix audit-trail/2026/12/20/run \
//     --object-lock-mode GOVERNANCE --retain-until 2034-01-01T00:00:00Z --upload
//
// Exit: 0 OK; 1 fallo de exportación; 2 uso/lectura/escritura.
// ============================================================================

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const REPORT_KIND = 'stage11-audit-trail-export';
export const MANIFEST_KIND = 'stage11-audit-trail-manifest';
export const MANIFEST_NAME = 'manifest.json';
export const OBJECT_LOCK_MODES = ['GOVERNANCE', 'COMPLIANCE'];
export const GITHUB_API = 'https://api.github.com';
export const EVIDENCE_SECTIONS = [
  { key: 'gitHistory', file: 'git-history.json' },
  { key: 'approvalsWaivers', file: 'approvals-waivers.json' },
  { key: 'deploymentEvents', file: 'deployment-events.json' },
  { key: 'incidents', file: 'incidents.json' },
  { key: 'cloudTrail', file: 'cloudtrail.json' },
];
export const AUDIT_LOG_GAP = {
  source: 'github-audit-log',
  reason:
    'GitHub audit log API and streaming are not available on Free/Team plans',
  gitEventsRetentionDays: 7,
  acceptedGap: true,
};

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
  if (typeof value !== 'string' || value.trim() === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const content = `${JSON.stringify(value, null, 2)}\n`;
  fs.writeFileSync(filePath, content);
  return content;
}

function githubHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'project-one-audit-trail-export',
  };
}

async function fetchJson(url, token, fetchImpl) {
  const response = await fetchImpl(url, { headers: githubHeaders(token) });
  if (!response.ok) {
    throw new Error(`GitHub API ${response.status} for ${url}`);
  }
  return response.json();
}

export async function collectGithubAudit({
  repo,
  token,
  org,
  enterprise = false,
  days = 1,
  now = new Date(),
  fetchImpl = fetch,
} = {}) {
  if (!repo || !token) {
    throw new Error('repo and token are required for GitHub polling');
  }
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) throw new Error('now must be a valid date');
  const since = new Date(
    nowDate.getTime() - Math.max(1, days) * 86_400_000
  ).toISOString();
  const runs = await fetchJson(
    `${GITHUB_API}/repos/${repo}/actions/runs?per_page=100&created=${encodeURIComponent(`>=${since}`)}`,
    token,
    fetchImpl
  );
  const workflowRuns = Array.isArray(runs?.workflow_runs)
    ? runs.workflow_runs
    : Array.isArray(runs)
      ? runs
      : [];
  const logs = {};
  for (const run of workflowRuns) {
    if (!run?.id) continue;
    const url = `${GITHUB_API}/repos/${repo}/actions/runs/${run.id}/logs`;
    try {
      const response = await fetchImpl(url, {
        headers: githubHeaders(token),
      });
      if (response.ok) {
        logs[String(run.id)] = await response.text();
      } else {
        logs[String(run.id)] = `unavailable: HTTP ${response.status}`;
      }
    } catch (error) {
      logs[String(run.id)] = `unavailable: ${error.message}`;
    }
  }
  const files = {
    'actions-runs.json': workflowRuns,
    'actions-logs.json': logs,
  };
  const gaps = [];
  if (enterprise) {
    if (!org) throw new Error('org is required when enterprise is true');
    files['audit-log.json'] = await fetchJson(
      `${GITHUB_API}/orgs/${org}/audit-log?per_page=100&include=git`,
      token,
      fetchImpl
    );
  } else {
    files['audit-log-gap.json'] = {
      ...AUDIT_LOG_GAP,
      detectedAt: nowDate.toISOString(),
    };
    gaps.push(AUDIT_LOG_GAP);
  }
  return { files, gaps };
}

export function loadEvidence(evidencePath) {
  if (!evidencePath) {
    return {
      files: {},
      gaps: EVIDENCE_SECTIONS.map((section) => ({
        source: section.key,
        reason:
          'evidence supplied out-of-band (periodic export captures Actions runs/logs only)',
        acceptedGap: true,
      })),
    };
  }
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(evidencePath, 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read evidence ${evidencePath}: ${error.message}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Evidence input must be an object');
  }
  const files = {};
  const gaps = [];
  for (const section of EVIDENCE_SECTIONS) {
    if (parsed[section.key] !== undefined) {
      files[section.file] = parsed[section.key];
    } else {
      gaps.push({
        source: section.key,
        reason: 'section missing from evidence input',
        acceptedGap: false,
      });
    }
  }
  return { files, gaps };
}

export function serializeFile(value) {
  return typeof value === 'string'
    ? value
    : `${JSON.stringify(value, null, 2)}\n`;
}

export function buildManifest({
  files,
  generatedAt,
  gaps = [],
  storage = null,
}) {
  const entries = Object.keys(files)
    .sort()
    .map((name) => {
      const content = serializeFile(files[name]);
      const bytes = Buffer.byteLength(content, 'utf8');
      return { path: name, sha256: sha256(content), bytes };
    });
  return {
    kind: MANIFEST_KIND,
    generatedAt,
    files: entries,
    gaps,
    storage,
  };
}

export function buildUploadPlan({
  manifest,
  bucket,
  prefix,
  objectLockMode,
  retainUntil,
}) {
  const entries = [
    ...manifest.files.map((file) => ({
      path: file.path,
      sha256: file.sha256,
    })),
  ];
  return {
    bucket,
    prefix,
    objectLockMode,
    retainUntil,
    immutable: true,
    objects: entries.map((entry) => ({
      key: `${prefix}/${entry.path}`,
      path: entry.path,
      sha256: entry.sha256,
      objectLockMode,
      retainUntil,
    })),
  };
}

export function validateStorageConfig({
  bucket,
  prefix,
  objectLockMode,
  retainUntil,
  now,
}) {
  const errors = [];
  if (!bucket || typeof bucket !== 'string') errors.push('bucket is required');
  if (!prefix || typeof prefix !== 'string') errors.push('prefix is required');
  if (!OBJECT_LOCK_MODES.includes(objectLockMode)) {
    errors.push(
      `objectLockMode must be one of ${OBJECT_LOCK_MODES.join(', ')}`
    );
  }
  const retainDate = parseDate(retainUntil);
  if (!retainDate) {
    errors.push('retainUntil must be a valid ISO date');
  } else if (now && retainDate.getTime() <= now.getTime()) {
    errors.push('retainUntil must be in the future');
  }
  return errors;
}

export async function exportAuditTrail({
  evidencePath,
  github = null,
  outDir = 'audit-trail/export',
  out = 'audit-trail/audit-trail-report.json',
  now = new Date(),
  storage = null,
  upload = false,
  execImpl = null,
  fetchImpl = fetch,
} = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return { code: 2, error: 'now must be a valid date' };
  }
  const generatedAt = nowDate.toISOString();
  const files = {};
  const gaps = [];

  try {
    const evidence = loadEvidence(evidencePath);
    Object.assign(files, evidence.files);
    gaps.push(...evidence.gaps);
    if (github) {
      const collected = await collectGithubAudit({
        ...github,
        now: nowDate,
        fetchImpl,
      });
      Object.assign(files, collected.files);
      gaps.push(...collected.gaps);
    } else {
      gaps.push({
        source: 'actionsRuns',
        reason: 'GitHub polling not requested',
        acceptedGap: false,
      });
      if (!files['audit-log-gap.json']) {
        files['audit-log-gap.json'] = {
          ...AUDIT_LOG_GAP,
          detectedAt: generatedAt,
        };
        gaps.push(AUDIT_LOG_GAP);
      }
    }
  } catch (error) {
    return { code: 1, error: error.message };
  }

  let storageConfig = null;
  if (storage) {
    const storageErrors = validateStorageConfig({
      ...storage,
      now: nowDate,
    });
    if (storageErrors.length > 0) {
      return { code: 2, error: storageErrors.join('; ') };
    }
    storageConfig = {
      bucket: storage.bucket,
      prefix: storage.prefix,
      objectLockMode: storage.objectLockMode,
      retainUntil: storage.retainUntil,
      immutable: true,
    };
  } else if (upload) {
    return {
      code: 2,
      error:
        'upload requires bucket, prefix, object lock mode, and retain-until',
    };
  }

  const serialized = Object.fromEntries(
    Object.keys(files)
      .sort()
      .map((name) => [name, serializeFile(files[name])])
  );
  const manifest = buildManifest({
    files: serialized,
    generatedAt,
    gaps,
    storage: storageConfig,
  });
  try {
    fs.mkdirSync(outDir, { recursive: true });
    for (const name of Object.keys(serialized).sort()) {
      fs.writeFileSync(path.join(outDir, name), serialized[name]);
    }
    fs.writeFileSync(
      path.join(outDir, MANIFEST_NAME),
      `${JSON.stringify(manifest, null, 2)}\n`
    );
  } catch (error) {
    return { code: 2, error: `Cannot write export: ${error.message}` };
  }

  let uploadPlan = null;
  if (storageConfig) {
    uploadPlan = buildUploadPlan({
      manifest,
      ...storageConfig,
    });
    if (upload) {
      const exec = execImpl || execFileSync;
      try {
        for (const object of [
          ...uploadPlan.objects,
          {
            key: `${storageConfig.prefix}/${MANIFEST_NAME}`,
            path: MANIFEST_NAME,
            objectLockMode: storageConfig.objectLockMode,
            retainUntil: storageConfig.retainUntil,
          },
        ]) {
          exec('aws', [
            's3api',
            'put-object',
            '--bucket',
            storageConfig.bucket,
            '--key',
            object.key,
            '--body',
            path.join(outDir, object.path),
            '--object-lock-mode',
            object.objectLockMode,
            '--object-lock-retain-until-date',
            object.retainUntil,
          ]);
        }
      } catch (error) {
        return {
          code: 1,
          error: `Upload failed: ${error.message}`,
          manifest,
          uploadPlan,
        };
      }
    }
  }

  const report = {
    kind: REPORT_KIND,
    generatedAt,
    outDir,
    fileCount: manifest.files.length,
    manifestSha256: sha256(
      fs.readFileSync(path.join(outDir, MANIFEST_NAME), 'utf8')
    ),
    sources: manifest.files.map((file) => file.path),
    gaps,
    storage: storageConfig,
    uploaded: Boolean(upload),
    uploadPlan,
  };
  if (out) {
    try {
      writeJson(out, report);
    } catch (error) {
      return { code: 2, error: `Cannot write report: ${error.message}` };
    }
  }
  return { code: 0, report, manifest, uploadPlan };
}

export function verifyManifestIntegrity({ dir, manifest }) {
  const errors = [];
  const checks = {
    manifest: false,
    hashes: false,
    completeness: false,
    storage: true,
  };
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return {
      verdict: 'FAIL',
      checks,
      errors: ['manifest must be an object'],
      filesVerified: 0,
    };
  }
  if (manifest.kind !== MANIFEST_KIND) {
    errors.push(`manifest kind must be ${MANIFEST_KIND}`);
  }
  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    errors.push('manifest must list at least one file');
  }
  if (!parseDate(manifest.generatedAt)) {
    errors.push('manifest must have a valid generatedAt');
  }
  checks.manifest = errors.length === 0;

  if (manifest.storage) {
    for (const mode of [manifest.storage.objectLockMode]) {
      if (!OBJECT_LOCK_MODES.includes(mode)) {
        errors.push(
          `storage objectLockMode must be one of ${OBJECT_LOCK_MODES.join(', ')}`
        );
        checks.storage = false;
      }
    }
    if (!parseDate(manifest.storage.retainUntil)) {
      errors.push('storage retainUntil must be a valid date');
      checks.storage = false;
    }
    if (manifest.storage.immutable !== true) {
      errors.push('storage must be marked immutable');
      checks.storage = false;
    }
  }

  const listed = new Set();
  let filesVerified = 0;
  if (Array.isArray(manifest.files)) {
    for (const entry of manifest.files) {
      if (
        !entry ||
        typeof entry.path !== 'string' ||
        typeof entry.sha256 !== 'string'
      ) {
        errors.push('manifest file entries must have path and sha256');
        continue;
      }
      listed.add(entry.path);
      const filePath = path.join(dir, entry.path);
      if (!fs.existsSync(filePath)) {
        errors.push(`missing file ${entry.path}`);
        continue;
      }
      const content = fs.readFileSync(filePath);
      if (sha256(content) !== entry.sha256) {
        errors.push(`hash mismatch for ${entry.path}`);
        continue;
      }
      if (Number.isFinite(entry.bytes) && content.length !== entry.bytes) {
        errors.push(`size mismatch for ${entry.path}`);
        continue;
      }
      filesVerified += 1;
    }
  }
  checks.hashes = errors.every(
    (error) => !/hash mismatch|size mismatch/.test(error)
  );

  if (fs.existsSync(dir)) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.name === MANIFEST_NAME) continue;
      if (entry.isDirectory()) {
        errors.push(`unexpected directory ${entry.name}`);
        continue;
      }
      if (!listed.has(entry.name)) {
        errors.push(`unexpected file ${entry.name}`);
      }
    }
  } else {
    errors.push(`export directory not found: ${dir}`);
  }
  checks.completeness =
    checks.manifest &&
    errors.every((error) => !/unexpected|missing file/.test(error));

  const verdict = errors.length === 0 ? 'PASS' : 'FAIL';
  return { verdict, checks, errors, filesVerified };
}

function main(argv) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log('Usage: audit-trail-export.mjs [options]');
    return 0;
  }
  const nowDate = args.now ? parseDate(args.now) : new Date();
  if (args.now && !nowDate) {
    console.error(`Invalid --now value: ${args.now}`);
    return 2;
  }
  const storage =
    args.bucket ||
    args.prefix ||
    args['object-lock-mode'] ||
    args['retain-until']
      ? {
          bucket: args.bucket,
          prefix: args.prefix,
          objectLockMode: args['object-lock-mode'],
          retainUntil: args['retain-until'],
        }
      : null;
  const github = args.github
    ? {
        repo: args.repo,
        token: args.token,
        org: args.org,
        enterprise: Boolean(args.enterprise),
        days: args.days ? Number(args.days) : 1,
      }
    : null;
  exportAuditTrail({
    evidencePath: args.evidence,
    github,
    outDir: args['out-dir'] || 'audit-trail/export',
    out: args.out || 'audit-trail/audit-trail-report.json',
    now: nowDate,
    storage,
    upload: Boolean(args.upload),
  })
    .then((result) => {
      if (result.code !== 0) {
        console.error(result.error || 'audit trail export failed');
        process.exitCode = result.code;
        return;
      }
      console.log(
        `Audit trail export OK: ${result.report.fileCount} file(s), manifest ${result.report.manifestSha256.slice(0, 12)}…, ${result.report.gaps.length} gap(s)`
      );
      process.exitCode = 0;
    })
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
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
  process.exitCode = main(process.argv.slice(2)) ?? 0;
}
