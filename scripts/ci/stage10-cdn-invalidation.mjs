#!/usr/bin/env node

// ============================================================================
// stage10-cdn-invalidation.mjs — Invalidacion de CDN (CloudFront) Stage 10
// (change `cd-stage10-cdn-invalidation`).
// ============================================================================
// Reglas:
//   1. Solo se invalidan paths NO versionados (sin hash en el nombre). Los
//      assets con hash se saltan.
//   2. La invalidacion corre despues de llegar al 100% del rollout; si el
//      rollout no llego al 100% → FAIL.
//   3. Cuota de 1.000 paths gratis/mes de TODA la cuenta AWS (un comodin
//      cuenta como 1). Se lleva contador por mes; si se excede → warning.
//   4. Si no se usa CloudFront (sin distribution id) → N/A, exit 0.
//   5. Un fallo de invalidacion es advisory: exit 0 + warning; no bloquea el
//      release.
//
// Uso:
//   node scripts/ci/stage10-cdn-invalidation.mjs \
//     [--distribution-id <id>] [--paths /index.html,/,/*] \
//     [--paths-file deploy/cdn/invalidation-paths.txt] \
//     [--rollout-weight 100] [--monthly-limit 1000] \
//     [--quota-ledger stage10-reports/cdn-quota.json] \
//     [--dry-run] [--now <iso>] [--out stage10-reports/cdn-invalidation.json]
// Exit 0 PASS / N/A / ADVISORY, 1 FAIL (precondicion), 2 error de uso.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const REPORT_KIND = 'stage10-cdn-invalidation';
export const DEFAULT_MONTHLY_LIMIT = 1000;
export const DEFAULT_PATHS_FILE = 'deploy/cdn/invalidation-paths.txt';
export const DEFAULT_QUOTA_LEDGER = 'stage10-reports/cdn-quota.json';

const VERSIONED_HASH_RE = /[-._][0-9a-fA-F]{8,}(?=[./-]|$)/;

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim())) {
    return Number.parseFloat(value.trim());
  }
  return null;
}

export function monthKey(now = new Date()) {
  const date = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(date.getTime())) return null;
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * True si el path corresponde a un asset con hash en el nombre.
 * p. ej. /assets/index-3f2a1b9c.js, /main.a1b2c3d4.css
 */
export function isVersionedPath(value) {
  const raw = normalizeText(value);
  if (!raw) return false;
  const withoutQuery = raw.split(/[?#]/)[0];
  const base = withoutQuery.split('/').pop() ?? '';
  return VERSIONED_HASH_RE.test(base);
}

/**
 * Separa paths no versionados (a invalidar) de los versionados (se saltan).
 * Rechaza paths invalidos (sin '/' inicial y que no sean comodin '*').
 */
export function classifyPaths(paths = []) {
  const invalidate = [];
  const skipped = [];
  const errors = [];
  const seen = new Set();
  for (const item of Array.isArray(paths) ? paths : []) {
    const raw = normalizeText(item);
    if (!raw) continue;
    if (seen.has(raw)) continue;
    seen.add(raw);
    if (!(raw.startsWith('/') || raw === '*' || raw === '/*')) {
      errors.push(
        `path invalido "${raw}" (debe empezar por "/" o ser comodin "*" / "/*", fail-closed)`
      );
      continue;
    }
    if (isVersionedPath(raw)) {
      skipped.push({ path: raw, reason: 'versioned-hash' });
      continue;
    }
    invalidate.push(raw);
  }
  return { invalidate, skipped, errors };
}

/**
 * Cuota mensual account-wide: 1.000 paths gratis/mes (un comodin cuenta 1).
 * El contador se reinicia al cambiar de mes.
 */
export function evaluateQuota({
  ledger = null,
  month = monthKey(new Date()),
  additional = 0,
  monthlyLimit = DEFAULT_MONTHLY_LIMIT,
} = {}) {
  const warnings = [];
  const errors = [];
  const limit = toNumber(monthlyLimit);
  if (limit === null || limit <= 0) {
    return {
      status: 'INVALID',
      errors: [
        `monthly-limit invalido: "${monthlyLimit}" (entero > 0, fail-closed)`,
      ],
      warnings,
      month,
      used: 0,
      additional: 0,
      total: 0,
      limit: null,
      remaining: 0,
    };
  }
  const add = toNumber(additional);
  if (add === null || add < 0) {
    errors.push(
      `additional invalido: "${additional}" (entero >= 0, fail-closed)`
    );
  }
  let used = 0;
  if (isPlainObject(ledger) && ledger.month === month) {
    const prev = toNumber(ledger.count);
    used = prev !== null && prev >= 0 ? Math.floor(prev) : 0;
  }
  const total = used + (add !== null && add >= 0 ? Math.floor(add) : 0);
  const exceeded = total > limit;
  const remaining = Math.max(0, limit - total);
  if (exceeded) {
    warnings.push(
      `cuota CDN excedida: ${total} paths en ${month} > ${limit} gratis/mes de toda la cuenta AWS (un comodin cuenta como 1); revisar costo`
    );
  }
  return {
    status: errors.length > 0 ? 'INVALID' : exceeded ? 'EXCEEDED' : 'OK',
    errors,
    warnings,
    month,
    used,
    additional: add !== null && add >= 0 ? Math.floor(add) : 0,
    total,
    limit,
    remaining,
  };
}

export function buildInvalidationArgs({ distributionId, paths = [] } = {}) {
  return [
    'cloudfront',
    'create-invalidation',
    '--distribution-id',
    normalizeText(distributionId),
    '--paths',
    ...paths.map((item) => normalizeText(item)),
  ];
}

function defaultExec(args) {
  return execFileSync('aws', args, { encoding: 'utf8', stdio: 'pipe' });
}

/**
 * Ejecuta `aws cloudfront create-invalidation`. Devuelve ok/error; nunca lanza.
 */
export function runCloudFrontInvalidation({
  distributionId,
  paths = [],
  exec = defaultExec,
} = {}) {
  const args = buildInvalidationArgs({ distributionId, paths });
  try {
    const output = exec(args);
    return {
      ok: true,
      command: ['aws', ...args],
      output: typeof output === 'string' ? output.trim() : String(output ?? ''),
      error: null,
    };
  } catch (error) {
    return {
      ok: false,
      command: ['aws', ...args],
      output: '',
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Evalua el gate completo de invalidacion CDN.
 */
export function evaluateGate({
  distributionId = '',
  paths = [],
  rolloutWeight = 100,
  quotaLedger = null,
  monthlyLimit = DEFAULT_MONTHLY_LIMIT,
  now = new Date(),
  dryRun = false,
  invalidator = null,
  inputErrors = [],
} = {}) {
  const date = now instanceof Date ? now : new Date(now);
  const generatedAt = Number.isNaN(date.getTime())
    ? new Date().toISOString()
    : date.toISOString();
  const month = monthKey(date);
  const id = normalizeText(distributionId);
  const errors = [...inputErrors];
  const warnings = [];
  const weight = toNumber(rolloutWeight);
  if (weight === null || weight < 0 || weight > 100) {
    errors.push(
      `rollout-weight invalido: "${rolloutWeight}" (0..100, fail-closed)`
    );
  } else if (weight < 100) {
    errors.push(
      `rollout no llego al 100% (peso ${weight}): la invalidacion CDN solo corre despues del 100% (fail-closed)`
    );
  }
  if (!id) {
    const verdict = errors.length > 0 ? 'FAIL' : 'N/A';
    return {
      version: 1,
      kind: REPORT_KIND,
      generatedAt,
      verdict,
      status: verdict,
      advisory: true,
      cloudfront: { configured: false, distributionId: null },
      rolloutWeight: weight,
      paths: { invalidate: [], skipped: [] },
      quota: {
        status: 'N/A',
        month,
        used: 0,
        additional: 0,
        total: 0,
        limit: toNumber(monthlyLimit) ?? null,
        remaining: toNumber(monthlyLimit) ?? 0,
        errors: [],
        warnings: [],
      },
      invalidation: { status: 'skipped' },
      ledgerNext: null,
      warnings:
        verdict === 'N/A'
          ? [
              'CloudFront no configurado (sin distribution id): N/A, no bloquea el release',
            ]
          : warnings,
      errors,
    };
  }
  const classified = classifyPaths(paths);
  errors.push(...classified.errors);
  if (weight !== null && weight >= 100 && classified.invalidate.length === 0) {
    warnings.push(
      'sin paths no versionados que invalidar (los assets con hash no se invalidan)'
    );
  }
  const quota = evaluateQuota({
    ledger: quotaLedger,
    month,
    additional: classified.invalidate.length,
    monthlyLimit,
  });
  errors.push(...quota.errors);
  warnings.push(...quota.warnings);
  const base = {
    version: 1,
    kind: REPORT_KIND,
    generatedAt,
    advisory: false,
    cloudfront: { configured: true, distributionId: id },
    rolloutWeight: weight,
    paths: {
      invalidate: classified.invalidate,
      skipped: classified.skipped,
    },
    quota: {
      status: quota.status,
      month: quota.month,
      used: quota.used,
      additional: quota.additional,
      total: quota.total,
      limit: quota.limit,
      remaining: quota.remaining,
      errors: quota.errors,
      warnings: quota.warnings,
    },
    ledgerNext: null,
    warnings,
    errors,
  };
  if (errors.length > 0) {
    return {
      ...base,
      verdict: 'FAIL',
      status: 'FAIL',
      invalidation: { status: 'failed', reason: 'precondicion' },
    };
  }
  if (classified.invalidate.length === 0) {
    return {
      ...base,
      verdict: 'PASS',
      status: 'PASS',
      invalidation: { status: 'skipped', reason: 'sin paths no versionados' },
    };
  }
  let result;
  if (dryRun) {
    result = {
      ok: true,
      command: [
        'aws',
        ...buildInvalidationArgs({
          distributionId: id,
          paths: classified.invalidate,
        }),
      ],
      output: '',
      error: null,
    };
  } else if (typeof invalidator === 'function') {
    const args = buildInvalidationArgs({
      distributionId: id,
      paths: classified.invalidate,
    });
    result = invalidator({
      args,
      command: ['aws', ...args],
      distributionId: id,
      paths: classified.invalidate,
    });
  } else {
    result = runCloudFrontInvalidation({
      distributionId: id,
      paths: classified.invalidate,
    });
  }
  if (!result || result.ok !== true) {
    const reason = result?.error || 'fallo desconocido';
    warnings.push(
      `invalidacion CDN fallo (advisory, no bloquea el release): ${reason}`
    );
    return {
      ...base,
      verdict: 'ADVISORY',
      status: 'ADVISORY',
      advisory: true,
      warnings,
      invalidation: {
        status: 'failed',
        command: result?.command ?? null,
        error: reason,
        dryRun: Boolean(dryRun),
      },
    };
  }
  const ledgerNext = dryRun
    ? null
    : {
        month,
        count: quota.total,
        limit: quota.limit,
        updatedAt: generatedAt,
      };
  return {
    ...base,
    verdict: 'PASS',
    status: 'PASS',
    advisory: Boolean(dryRun),
    ledgerNext,
    invalidation: {
      status: dryRun ? 'dry-run' : 'applied',
      command: result.command ?? null,
      output: result.output ?? '',
      error: null,
      dryRun: Boolean(dryRun),
    },
  };
}

function parseArgs(argv) {
  const args = { paths: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      if (key === 'paths') args.paths.push(value);
      else args[key] = value;
      i += 1;
    } else {
      args[key] = 'true';
    }
  }
  return args;
}

function readPathsFile(filePath) {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) return { paths: [], error: null };
  try {
    const lines = fs
      .readFileSync(resolved, 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== '' && !line.startsWith('#'));
    return { paths: lines, error: null };
  } catch (error) {
    return {
      paths: [],
      error: `paths-file invalido ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

function runCli(argv) {
  const args = parseArgs(argv);
  const outPath = path.resolve(
    args.out || 'stage10-reports/cdn-invalidation.json'
  );
  const ledgerPath = path.resolve(args['quota-ledger'] || DEFAULT_QUOTA_LEDGER);
  const distributionId =
    args['distribution-id'] ??
    process.env.STAGE10_CLOUDFRONT_DISTRIBUTION_ID ??
    '';
  const rawWeight =
    args['rollout-weight'] ?? process.env.STAGE10_ROLLOUT_WEIGHT ?? '100';
  const rolloutWeight =
    normalizeText(rawWeight) === '' ? '100' : normalizeText(rawWeight);
  const inputErrors = [];
  let paths = [];
  if (args.paths.length > 0) {
    paths = args.paths.flatMap((value) =>
      String(value)
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item !== '')
    );
  } else {
    const pathsFile = args['paths-file'] || DEFAULT_PATHS_FILE;
    const read = readPathsFile(pathsFile);
    if (read.error) inputErrors.push(read.error);
    paths = read.paths;
  }
  let quotaLedger = null;
  if (fs.existsSync(ledgerPath)) {
    try {
      quotaLedger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
    } catch (error) {
      inputErrors.push(
        `quota-ledger invalido: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
  const report = evaluateGate({
    distributionId,
    paths,
    rolloutWeight,
    quotaLedger,
    monthlyLimit: args['monthly-limit'] ?? DEFAULT_MONTHLY_LIMIT,
    now: args.now || new Date(),
    dryRun: args['dry-run'] === 'true',
    inputErrors,
  });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  if (report.ledgerNext) {
    fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });
    fs.writeFileSync(
      ledgerPath,
      `${JSON.stringify(report.ledgerNext, null, 2)}\n`
    );
  }
  for (const warning of report.warnings) {
    console.log(`::warning title=Stage 10 CDN invalidation::${warning}`);
  }
  if (report.verdict === 'FAIL') {
    console.error('❌ Stage 10 CDN invalidation FAIL (precondicion):');
    for (const error of report.errors) console.error(`   ${error}`);
    console.error(`   report=${outPath}`);
    return 1;
  }
  if (report.verdict === 'N/A') {
    console.log(
      `⏭️  Stage 10 CDN invalidation N/A (sin CloudFront configurado) → ${outPath}`
    );
    return 0;
  }
  if (report.verdict === 'ADVISORY') {
    console.log(
      `⚠️  Stage 10 CDN invalidation ADVISORY (no bloquea el release) → ${outPath}`
    );
    return 0;
  }
  console.log(
    `✅ Stage 10 CDN invalidation PASS: ${report.paths.invalidate.length} path(s), quota ${report.quota.total}/${report.quota.limit} → ${outPath}`
  );
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
