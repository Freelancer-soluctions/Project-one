#!/usr/bin/env node

// ============================================================================
// registry-cleanup.mjs — limpieza del registro de contenedores (Stage 11,
// change `ci-stage11-registry-cleanup`).
// ============================================================================
// Borra digests ANTIGUOS y NO REFERENCIADOS de GHCR junto con su bundle de
// attestation. Reglas (ver openspec/changes/ci-stage11-registry-cleanup/):
//
//   - NUNCA se borran "untagged" a ciegas: un version untagged solo es
//     candidato si es un índice completo (mediaType manifest.list /
//     image.index). Los manifests por plataforma (`vnd.docker.reference.type:
//     child`) y los bundles de attestation/firma (tag `.att`/`.sbom`/`.sig`,
//     mediaType attestation, `vnd.docker.reference.type: attestation-manifest`)
//     nunca se borran por separado; el attestation viaja con su digest sujeto.
//   - Guard de digests protegidos: desplegados (staging/prod), digest previo de
//     prod (rollback gate) y digests ligados a releases dentro de la retención.
//   - Dry-run por defecto: el borrado real exige `--apply` Y que el paquete
//     coincida con `REGISTRY_CLEANUP_PACKAGE` (allowlist explícita; permite
//     probar contra un paquete de prueba antes de activar).
//   - Tope por corrida (`--max-delete`, default 5): se borran como máximo N
//     digests (los más antiguos primero).
//   - Borrados en lotes con pausa (`--batch-size` / `--batch-delay-ms`) para
//     no golpear el rate limit de la API del registro.
//   - Fail-closed: versión sin digest válido, sin fecha, o lista de protegidos
//     malformada -> no se borra; error de uso -> exit 1.
//
// GHCR permite restaurar una versión borrada durante 30 días (RESTORE_WINDOW).
//
// Uso:
//   node scripts/ci/registry-cleanup.mjs --versions versions.json \
//     --protected protected.json --package owner/name [--retention-days 90] \
//     [--max-delete 5] [--owner-type org|user] [--apply] [--now ISO]
//
// Salida: reporte JSON en stdout. Exit 0 = OK (dry-run o apply sin fallos);
// 1 = error de uso, guard violado o algún borrado falló.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPORT_KIND = 'stage11-registry-cleanup';
export const DEFAULT_RETENTION_DAYS = 90;
export const DEFAULT_MAX_DELETE = 5;
export const DEFAULT_BATCH_SIZE = 10;
export const DEFAULT_BATCH_DELAY_MS = 1000;
export const RESTORE_WINDOW_DAYS = 30;
export const API_BASE = 'https://api.github.com';
export const DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const REFERRER_TAG_PATTERN = /\.(att|sbom|sig)$/i;
const INDEX_MEDIA_TYPE_PATTERN = /manifest\.list|image\.index/i;

/**
 * ¿Es un digest completo `sha256:<64 hex>`?
 *
 * @param {unknown} value
 * @returns {boolean}
 */
export function isDigest(value) {
  return typeof value === 'string' && DIGEST_PATTERN.test(value.trim());
}

/**
 * Extrae el digest limpio de una ref (`sha256:...` o `repo@sha256:...`).
 * Devuelve null si no está fijada por digest completo (tags, digests cortos).
 *
 * @param {unknown} ref
 * @returns {string | null}
 */
export function parseDigestRef(ref) {
  const raw = String(ref ?? '').trim();
  if (isDigest(raw)) return raw;
  const at = raw.lastIndexOf('@');
  if (at > 0) {
    const digest = raw.slice(at + 1);
    if (isDigest(digest)) return digest;
  }
  return null;
}

/**
 * Normaliza una lista de refs fijadas por digest (array o string separado por
 * comas/espacios), valida cada una y elimina duplicados. Fail-closed: cualquier
 * ref que no esté fijada por digest completo lanza error.
 *
 * @param {unknown} refs
 * @param {string} [label]
 * @returns {string[]}
 */
export function normalizeDigestList(refs, label = 'digests') {
  const list = Array.isArray(refs) ? refs : String(refs ?? '').split(/[\s,]+/);
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed) continue;
    const digest = parseDigestRef(trimmed);
    if (!digest) {
      throw new Error(
        `${label}: referencia no fijada por digest completo (sha256:<64 hex>): "${trimmed}"`
      );
    }
    if (!seen.has(digest)) {
      seen.add(digest);
      out.push(digest);
    }
  }
  return out;
}

function versionTags(version) {
  const tags = version?.tags ?? version?.metadata?.container?.tags ?? [];
  return Array.isArray(tags) ? tags.map(String) : [];
}

function versionAnnotations(version) {
  const annotations =
    version?.annotations ?? version?.metadata?.container?.annotations ?? {};
  return annotations && typeof annotations === 'object' ? annotations : {};
}

function versionMediaType(version) {
  return String(
    version?.mediaType ?? version?.metadata?.container?.mediaType ?? ''
  );
}

function versionDate(version) {
  const raw =
    version?.createdAt ??
    version?.created_at ??
    version?.updatedAt ??
    version?.updated_at;
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

function versionDigest(version) {
  return parseDigestRef(version?.digest ?? version?.name);
}

/**
 * ¿Es un bundle de attestation/firma (referrer OCI)? Nunca es candidato por sí
 * mismo: se borra junto con su digest sujeto.
 *
 * @param {object} version
 * @returns {boolean}
 */
export function isAttestationVersion(version) {
  const tags = versionTags(version);
  if (tags.some((tag) => REFERRER_TAG_PATTERN.test(tag))) return true;
  if (/attestation/i.test(versionMediaType(version))) return true;
  const annotations = versionAnnotations(version);
  return (
    String(annotations['vnd.docker.reference.type'] ?? '') ===
    'attestation-manifest'
  );
}

/**
 * ¿Es un manifest por plataforma (hijo de un índice)? Nunca se borra a ciegas.
 *
 * @param {object} version
 * @returns {boolean}
 */
export function isPlatformManifest(version) {
  const annotations = versionAnnotations(version);
  return String(annotations['vnd.docker.reference.type'] ?? '') === 'child';
}

/**
 * ¿Es un digest completo? Exige digest válido, no ser attestation ni manifest
 * por plataforma, y estar etiquetado o ser un índice de imagen (un untagged
 * sin prueba de índice se trata como no-completo y NO se borra).
 *
 * @param {object} version
 * @returns {boolean}
 */
export function isCompleteDigest(version) {
  if (!versionDigest(version)) return false;
  if (isAttestationVersion(version) || isPlatformManifest(version)) {
    return false;
  }
  if (versionTags(version).length > 0) return true;
  return INDEX_MEDIA_TYPE_PATTERN.test(versionMediaType(version));
}

/**
 * Digest sujeto de un bundle de attestation: `vnd.docker.reference.digest`,
 * campo `subjectDigest`/`subject`, o tag cosign `sha256-<hex>.att`.
 *
 * @param {object} version
 * @returns {string | null}
 */
export function attestationSubjectDigest(version) {
  const annotations = versionAnnotations(version);
  const declared = parseDigestRef(
    annotations['vnd.docker.reference.digest'] ??
      version?.subjectDigest ??
      version?.subject
  );
  if (declared) return declared;
  for (const tag of versionTags(version)) {
    const match = /^sha256-([0-9a-f]{64})(?:\.(?:att|sbom|sig))?$/i.exec(tag);
    if (match) return `sha256:${match[1].toLowerCase()}`;
  }
  return null;
}

/**
 * Conjunto de digests protegidos: desplegados (staging/prod), digest previo de
 * producción (rollback) y digests ligados a releases dentro de la retención.
 * Fail-closed: una ref malformada o un release sin fecha lanza error.
 *
 * @param {object} [input]
 * @param {unknown[]} [input.deployed]
 * @param {unknown[]} [input.previousProd]
 * @param {Array<{digest: string, createdAt: string | number}>} [input.releases]
 * @param {Date | string | number} [input.now]
 * @param {number} [input.retentionDays]
 * @returns {Set<string>}
 */
export function collectProtectedDigests({
  deployed = [],
  previousProd = [],
  releases = [],
  now = new Date(),
  retentionDays = DEFAULT_RETENTION_DAYS,
} = {}) {
  const nowMs = toEpochMs(now, 'now');
  assertRetentionDays(retentionDays);
  const cutoffMs = nowMs - retentionDays * DAY_MS;
  const protectedSet = new Set();

  for (const digest of normalizeDigestList(deployed, 'deployed')) {
    protectedSet.add(digest);
  }
  for (const digest of normalizeDigestList(previousProd, 'previousProd')) {
    protectedSet.add(digest);
  }

  const list = Array.isArray(releases) ? releases : [];
  for (const release of list) {
    if (!release || typeof release !== 'object') {
      throw new Error(
        'releases: entrada inválida (se espera {digest, createdAt})'
      );
    }
    const digest = parseDigestRef(release.digest);
    if (!digest) {
      throw new Error(
        `releases: digest inválido "${String(release.digest ?? '')}" (fail-closed)`
      );
    }
    let createdAtMs;
    try {
      createdAtMs = toEpochMs(release.createdAt, 'release.createdAt');
    } catch {
      throw new Error(
        `releases: createdAt inválido para "${digest}" (fail-closed)`
      );
    }
    if (createdAtMs >= cutoffMs) protectedSet.add(digest);
  }

  return protectedSet;
}

/**
 * Plan de limpieza (determinista, sin efectos secundarios).
 *
 * @param {object} input
 * @param {object[]} input.versions versiones del paquete (API de GHCR)
 * @param {Set<string> | string[]} [input.protectedDigests]
 * @param {number} [input.retentionDays]
 * @param {number} [input.maxDelete]
 * @param {Date | string | number} [input.now]
 */
export function planCleanup({
  versions = [],
  protectedDigests = new Set(),
  retentionDays = DEFAULT_RETENTION_DAYS,
  maxDelete = DEFAULT_MAX_DELETE,
  now = new Date(),
} = {}) {
  const nowMs = toEpochMs(now, 'now');
  assertRetentionDays(retentionDays);
  assertMaxDelete(maxDelete);
  if (!Array.isArray(versions)) {
    throw new Error('versions debe ser un array');
  }

  const protectedSet =
    protectedDigests instanceof Set
      ? protectedDigests
      : new Set(normalizeDigestList(protectedDigests, 'protegidos'));
  for (const digest of protectedSet) {
    if (!isDigest(digest)) {
      throw new Error(
        `protegidos: digest inválido "${String(digest)}" (fail-closed)`
      );
    }
  }

  const cutoffMs = nowMs - retentionDays * DAY_MS;

  // Attestations agrupadas por digest sujeto (nunca candidatas por sí solas).
  const attestationsBySubject = new Map();
  for (const version of versions) {
    if (!isAttestationVersion(version)) continue;
    const subject = attestationSubjectDigest(version);
    if (!subject) continue;
    if (!attestationsBySubject.has(subject)) {
      attestationsBySubject.set(subject, []);
    }
    attestationsBySubject.get(subject).push({
      id: version?.id ?? null,
      digest: versionDigest(version),
      tags: versionTags(version),
    });
  }

  const candidates = [];
  const skipped = [];
  const seenDigests = new Set();

  for (const version of versions) {
    const digest = versionDigest(version);
    const base = {
      id: version?.id ?? null,
      digest,
      tags: versionTags(version),
    };

    if (!digest) {
      skipped.push({ ...base, reason: 'invalid-digest' });
      continue;
    }
    if (isAttestationVersion(version)) {
      skipped.push({ ...base, reason: 'attestation' });
      continue;
    }
    if (isPlatformManifest(version)) {
      skipped.push({ ...base, reason: 'platform-manifest' });
      continue;
    }
    if (protectedSet.has(digest)) {
      skipped.push({ ...base, reason: 'protected' });
      continue;
    }
    if (!isCompleteDigest(version)) {
      skipped.push({ ...base, reason: 'untagged-not-complete' });
      continue;
    }
    if (seenDigests.has(digest)) {
      skipped.push({ ...base, reason: 'duplicate-digest' });
      continue;
    }
    const created = versionDate(version);
    if (!created) {
      skipped.push({ ...base, reason: 'unknown-age' });
      continue;
    }
    if (created.getTime() >= cutoffMs) {
      skipped.push({ ...base, reason: 'within-retention' });
      continue;
    }
    seenDigests.add(digest);
    candidates.push({
      ...base,
      createdAt: created.toISOString(),
      createdMs: created.getTime(),
      attestations: attestationsBySubject.get(digest) ?? [],
    });
  }

  // Los más antiguos primero (determinista).
  candidates.sort(
    (a, b) =>
      a.createdMs - b.createdMs ||
      String(a.digest).localeCompare(String(b.digest), 'en')
  );

  const toDelete = candidates.slice(0, maxDelete).map(stripSortKey);
  const overflow = candidates.slice(maxDelete).map(stripSortKey);

  return {
    retentionDays,
    maxDelete,
    cutoff: new Date(cutoffMs).toISOString(),
    candidates: candidates.map(stripSortKey),
    toDelete,
    overflow,
    capped: overflow.length > 0,
    skipped,
    protectedCount: protectedSet.size,
  };
}

/**
 * Guard del modo destructivo. Dry-run siempre permitido; `apply` exige
 * `--package` y, si hay allowlist (`REGISTRY_CLEANUP_PACKAGE`), que coincida
 * (así se prueba en un paquete de prueba antes de activar el real).
 *
 * @param {object} input
 * @param {boolean} [input.apply]
 * @param {string} [input.packageName]
 * @param {string} [input.allowedPackage]
 * @returns {{mode: 'dry-run' | 'apply'}}
 */
export function assertApplyAllowed({
  apply = false,
  packageName = '',
  allowedPackage = '',
} = {}) {
  if (!apply) return { mode: 'dry-run' };
  const target = String(packageName ?? '').trim();
  if (!target) {
    throw new Error(
      'modo destructivo bloqueado: --apply requiere --package <owner/name>'
    );
  }
  const allowed = String(allowedPackage ?? '').trim();
  if (!allowed) {
    throw new Error(
      'modo destructivo bloqueado: REGISTRY_CLEANUP_PACKAGE no configurado (allowlist explícita requerida)'
    );
  }
  if (target !== allowed) {
    throw new Error(
      `modo destructivo bloqueado: --package "${target}" no coincide con REGISTRY_CLEANUP_PACKAGE "${allowed}"`
    );
  }
  return { mode: 'apply' };
}

/**
 * URL de la API de GitHub Packages para versiones de container.
 *
 * @param {object} input
 * @param {string} input.owner
 * @param {string} input.packageName
 * @param {string} [input.ownerType]
 * @param {number | string} [input.versionId]
 * @param {string} [input.apiBase]
 * @returns {string}
 */
export function packageVersionUrl({
  owner,
  packageName,
  ownerType = 'org',
  versionId,
  apiBase = API_BASE,
}) {
  const scope = ownerType === 'user' ? 'users' : 'orgs';
  const base = `${apiBase}/${scope}/${encodeURIComponent(owner)}/packages/container/${encodeURIComponent(packageName)}`;
  if (versionId === undefined || versionId === null || versionId === '') {
    return `${base}/versions`;
  }
  return `${base}/versions/${encodeURIComponent(String(versionId))}`;
}

/**
 * Cliente de borrado contra la API de GitHub Packages (DELETE 204).
 *
 * @param {object} input
 * @param {string} input.token
 * @param {string} input.owner
 * @param {string} input.packageName
 * @param {string} [input.ownerType]
 * @param {typeof fetch} [input.fetchImpl]
 * @param {string} [input.apiBase]
 * @returns {(version: {id?: number | string, digest?: string}) => Promise<void>}
 */
export function createVersionDeleter({
  token,
  owner,
  packageName,
  ownerType = 'org',
  fetchImpl = globalThis.fetch,
  apiBase = API_BASE,
}) {
  if (!token) {
    throw new Error('GH_TOKEN requerido para borrar versiones (fail-closed)');
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch no disponible en este runtime');
  }
  return async function deleteVersion(version) {
    const versionId = version?.id;
    if (versionId === undefined || versionId === null || versionId === '') {
      throw new Error(`versión sin id: ${version?.digest ?? 'desconocida'}`);
    }
    const url = packageVersionUrl({
      owner,
      packageName,
      ownerType,
      versionId,
      apiBase,
    });
    const response = await fetchImpl(url, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });
    if (response.status === 204 || response.status === 200) return;
    throw new Error(`DELETE ${url} falló con HTTP ${response.status}`);
  };
}

/**
 * Ejecuta el plan: en dry-run no llama a `deleteVersion`; en apply borra
 * primero el attestation de cada digest y luego el digest (si falla la
 * attestation, el digest NO se borra). Pausa entre lotes (rate limit).
 *
 * @param {object} input
 * @param {ReturnType<typeof planCleanup>} input.plan
 * @param {(version: object) => Promise<void>} [input.deleteVersion]
 * @param {boolean} [input.apply]
 * @param {number} [input.batchSize]
 * @param {number} [input.delayMs]
 * @param {(ms: number) => Promise<void>} [input.sleep]
 */
export async function executeCleanup({
  plan,
  deleteVersion,
  apply = false,
  batchSize = DEFAULT_BATCH_SIZE,
  delayMs = DEFAULT_BATCH_DELAY_MS,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  if (!plan || typeof plan !== 'object') {
    throw new Error('plan requerido');
  }
  if (!apply) {
    return {
      dryRun: true,
      planned: plan.toDelete,
      deleted: [],
      failed: [],
      operations: 0,
    };
  }
  if (typeof deleteVersion !== 'function') {
    throw new Error('deleteVersion requerido en modo apply');
  }
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new Error('batchSize debe ser un entero >= 1');
  }

  const deleted = [];
  const failed = [];
  let operations = 0;

  for (const item of plan.toDelete) {
    let attestationsOk = true;
    for (const attestation of item.attestations ?? []) {
      try {
        await deleteVersion({
          id: attestation.id,
          digest: attestation.digest,
          role: 'attestation',
          subject: item.digest,
        });
        deleted.push({
          id: attestation.id,
          digest: attestation.digest,
          role: 'attestation',
          subject: item.digest,
        });
      } catch (error) {
        attestationsOk = false;
        failed.push({
          id: attestation.id,
          digest: attestation.digest,
          role: 'attestation',
          subject: item.digest,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      operations += 1;
      if (operations % batchSize === 0 && delayMs > 0) await sleep(delayMs);
    }
    if (!attestationsOk) {
      failed.push({
        id: item.id,
        digest: item.digest,
        role: 'digest',
        error: 'digest no borrado: falló el borrado de su attestation',
      });
      continue;
    }
    try {
      await deleteVersion({
        id: item.id,
        digest: item.digest,
        role: 'digest',
        tags: item.tags,
      });
      deleted.push({
        id: item.id,
        digest: item.digest,
        role: 'digest',
        tags: item.tags,
      });
    } catch (error) {
      failed.push({
        id: item.id,
        digest: item.digest,
        role: 'digest',
        error: error instanceof Error ? error.message : String(error),
      });
    }
    operations += 1;
    if (operations % batchSize === 0 && delayMs > 0) await sleep(delayMs);
  }

  return { dryRun: false, planned: [], deleted, failed, operations };
}

function stripSortKey(item) {
  return {
    id: item.id,
    digest: item.digest,
    tags: item.tags,
    createdAt: item.createdAt,
    attestations: item.attestations,
  };
}

function assertRetentionDays(value) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`retentionDays inválido: ${String(value)}`);
  }
}

function assertMaxDelete(value) {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`maxDelete inválido (entero >= 0): ${String(value)}`);
  }
}

function toEpochMs(value, label) {
  let ms;
  if (value instanceof Date) {
    ms = value.getTime();
  } else if (typeof value === 'number') {
    ms = value > 1e12 ? value : value * 1000;
  } else {
    const raw = String(value ?? '').trim();
    if (!raw) throw new Error(`${label} vacío`);
    ms = new Date(raw).getTime();
  }
  if (!Number.isFinite(ms)) throw new Error(`${label} inválido`);
  return ms;
}

export function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      args[token.slice(2)] = value;
      i += 1;
    } else {
      args[token.slice(2)] = 'true';
    }
  }
  return args;
}

function readJsonFile(filePath, label) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(
      `no se pudo leer ${label} (${filePath}): ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

function parseIntegerArg(raw, fallback, label) {
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label} inválido: "${String(raw)}"`);
  }
  return value;
}

function splitPackage(packageName) {
  const raw = String(packageName ?? '').trim();
  const slash = raw.indexOf('/');
  if (slash <= 0 || slash === raw.length - 1) {
    throw new Error(`--package debe ser <owner>/<name>: "${raw}"`);
  }
  return { owner: raw.slice(0, slash), name: raw.slice(slash + 1) };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.versions) {
    throw new Error(
      'Uso: node scripts/ci/registry-cleanup.mjs --versions <file> [--protected <file>] --package <owner/name> [--apply]'
    );
  }

  const versions = readJsonFile(args.versions, 'versions');
  const protectedInput = args.protected
    ? readJsonFile(args.protected, 'protected')
    : {};
  const retentionDays = parseIntegerArg(
    args['retention-days'],
    DEFAULT_RETENTION_DAYS,
    '--retention-days'
  );
  if (retentionDays <= 0) {
    throw new Error('--retention-days debe ser > 0');
  }
  const maxDelete = parseIntegerArg(
    args['max-delete'],
    DEFAULT_MAX_DELETE,
    '--max-delete'
  );
  const batchSize = parseIntegerArg(
    args['batch-size'],
    DEFAULT_BATCH_SIZE,
    '--batch-size'
  );
  if (batchSize < 1) throw new Error('--batch-size debe ser >= 1');
  const delayMs = parseIntegerArg(
    args['batch-delay-ms'],
    DEFAULT_BATCH_DELAY_MS,
    '--batch-delay-ms'
  );
  const now = args.now ? new Date(args.now) : new Date();
  const packageFull = String(args.package ?? '').trim();
  const apply = args.apply === 'true' || args.apply === true;

  if (apply) {
    assertApplyAllowed({
      apply,
      packageName: packageFull,
      allowedPackage: process.env.REGISTRY_CLEANUP_PACKAGE,
    });
  }

  const protectedDigests = collectProtectedDigests({
    deployed: protectedInput.deployed ?? [],
    previousProd: protectedInput.previousProd ?? [],
    releases: protectedInput.releases ?? [],
    now,
    retentionDays,
  });

  const plan = planCleanup({
    versions,
    protectedDigests,
    retentionDays,
    maxDelete,
    now,
  });

  let execution = {
    dryRun: true,
    planned: plan.toDelete,
    deleted: [],
    failed: [],
    operations: 0,
  };
  if (apply) {
    const { owner, name } = splitPackage(packageFull);
    const deleteVersion = createVersionDeleter({
      token: process.env.GH_TOKEN,
      owner,
      packageName: name,
      ownerType: args['owner-type'] === 'user' ? 'user' : 'org',
    });
    execution = await executeCleanup({
      plan,
      deleteVersion,
      apply: true,
      batchSize,
      delayMs,
    });
  }

  const report = {
    kind: REPORT_KIND,
    generatedAt: now.toISOString(),
    mode: execution.dryRun ? 'dry-run' : 'apply',
    package: packageFull || null,
    restoreWindowDays: RESTORE_WINDOW_DAYS,
    retentionDays: plan.retentionDays,
    maxDelete: plan.maxDelete,
    cutoff: plan.cutoff,
    protectedCount: plan.protectedCount,
    candidateCount: plan.candidates.length,
    toDelete: plan.toDelete,
    overflowCount: plan.overflow.length,
    capped: plan.capped,
    skipped: plan.skipped,
    deleted: execution.deleted,
    failed: execution.failed,
  };
  console.log(JSON.stringify(report, null, 2));
  if (execution.failed.length > 0) process.exit(1);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(
      `::error::${error instanceof Error ? error.message : String(error)}`
    );
    process.exit(1);
  });
}
