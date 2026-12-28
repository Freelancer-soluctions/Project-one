#!/usr/bin/env node

// ============================================================================
// stage9-evidence-archive.mjs — Compliance evidence archive de Stage 9
// (change `cd-stage9-evidence-archive`).
// ============================================================================
// Copia duradera (antes del vencimiento de 90 d del artifact) de la evidencia
// de Stage 7 (accepted record + release readiness) + manifiesto
// (`evidence-manifest.json`, productor `ci-stage7-release-readiness-report`) +
// resúmenes de Stage 8. Verifica SHA-256 de cada archivo contra el manifiesto
// (fail-closed: falta o distinto → FAIL). Emite `archive-manifest.json`
// (tamper-evident, no inmutable: firma diferida a Stage 5/10).
//
// Uso:
//   node scripts/ci/stage9-evidence-archive.mjs \
//     --manifest <evidence-manifest.json> \
//     --input <dir> [--input <dir> ...] \
//     --out stage9-archive
// Exit 0 PASS, 1 FAIL.
// ============================================================================

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SHA256_RE = /^[0-9a-f]{64}$/;
const ARCHIVE_MANIFEST_NAME = 'archive-manifest.json';

export function sha256File(filePath) {
  return crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.resolve(filePath)))
    .digest('hex');
}

function isSafeRelative(relPath) {
  if (typeof relPath !== 'string' || relPath.trim() === '') return false;
  const normalized = relPath.replace(/\\/g, '/');
  if (path.isAbsolute(normalized)) return false;
  if (normalized.split('/').includes('..')) return false;
  return true;
}

function normalizeRel(relPath) {
  return relPath.replace(/\\/g, '/').replace(/^\.\//, '');
}

/**
 * Recorre los directorios de entrada y devuelve un mapa `relPath → absPath`.
 * Detecta conflictos (misma ruta relativa con contenido distinto).
 *
 * @param {string[]} inputDirs
 * @returns {{files: Map<string, string>, conflicts: string[]}}
 */
export function collectFiles(inputDirs = []) {
  const files = new Map();
  const conflicts = new Set();
  for (const dir of inputDirs) {
    if (!dir) continue;
    const root = path.resolve(dir);
    if (!fs.existsSync(root)) continue;
    if (!fs.statSync(root).isDirectory()) continue;
    const walk = (current, relBase) => {
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const abs = path.join(current, entry.name);
        const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          walk(abs, rel);
        } else if (entry.isFile()) {
          const existing = files.get(rel);
          if (existing) {
            if (sha256File(existing) !== sha256File(abs)) conflicts.add(rel);
          } else {
            files.set(rel, abs);
          }
        }
      }
    };
    walk(root, '');
  }
  return { files, conflicts: [...conflicts] };
}

function findManifestFile(relPath, files) {
  const normalized = normalizeRel(relPath);
  if (files.has(normalized)) return files.get(normalized);
  const suffix = `/${normalized}`;
  const suffixMatches = [...files.entries()].filter(([key]) =>
    key.endsWith(suffix)
  );
  if (suffixMatches.length === 1) return suffixMatches[0][1];
  const base = path.posix.basename(normalized);
  const baseMatches = [...files.entries()].filter(
    ([key]) => path.posix.basename(key) === base
  );
  if (baseMatches.length === 1) return baseMatches[0][1];
  return null;
}

function writeArchiveManifest(outRoot, record) {
  fs.mkdirSync(outRoot, { recursive: true });
  const target = path.join(outRoot, ARCHIVE_MANIFEST_NAME);
  fs.writeFileSync(target, `${JSON.stringify(record, null, 2)}\n`);
  return target;
}

/**
 * Verifica la evidencia contra el manifiesto y, si todo coincide, la copia al
 * directorio de archivo. Fail-closed ante hash distinto o archivo ausente.
 *
 * @param {object} input
 * @param {string} input.manifestPath ruta al `evidence-manifest.json`
 * @param {object|null} [input.manifest] contenido parseado del manifiesto
 * @param {string[]} [input.inputDirs] directorios con la evidencia descargada
 * @param {string} input.outDir directorio de salida del archivo
 * @param {Date|string} [input.now]
 * @returns {{verdict: 'PASS'|'FAIL', errors: string[], record: object, archiveManifestPath: string|null}}
 */
export function archiveEvidence({
  manifestPath = '',
  manifest = undefined,
  inputDirs = [],
  outDir = '',
  now = new Date(),
} = {}) {
  const errors = [];
  const generatedAt =
    now instanceof Date ? now.toISOString() : new Date(now).toISOString();

  let manifestDoc = manifest;
  if (manifestDoc === undefined) {
    try {
      manifestDoc = JSON.parse(
        fs.readFileSync(path.resolve(manifestPath), 'utf8')
      );
    } catch {
      manifestDoc = null;
    }
  }

  if (!outDir) errors.push('directorio de salida ausente (--out)');
  let manifestSha256 = null;
  if (!manifestPath || !fs.existsSync(path.resolve(manifestPath || ''))) {
    errors.push('manifiesto ausente en disco (fail-closed)');
  } else {
    manifestSha256 = sha256File(manifestPath);
  }
  if (!manifestDoc || typeof manifestDoc !== 'object') {
    errors.push('manifiesto ausente o inválido (fail-closed)');
  } else {
    if (manifestDoc.kind !== 'stage7-evidence-manifest') {
      errors.push(
        `manifiesto con kind inesperado: ${manifestDoc.kind ?? '(ausente)'} (se espera stage7-evidence-manifest)`
      );
    }
    if (!Array.isArray(manifestDoc.files) || manifestDoc.files.length === 0) {
      errors.push('manifiesto sin files (fail-closed)');
    }
  }

  const { files, conflicts } = collectFiles(inputDirs);
  for (const rel of conflicts) {
    errors.push(`archivo duplicado con hash distinto: ${rel}`);
  }

  const verifiedFiles = [];
  const toCopy = [];
  if (manifestDoc && Array.isArray(manifestDoc.files)) {
    for (const entry of manifestDoc.files) {
      const relPath = typeof entry?.path === 'string' ? entry.path.trim() : '';
      const expected = String(entry?.sha256 ?? '')
        .trim()
        .toLowerCase();
      if (!isSafeRelative(relPath)) {
        errors.push(`ruta inválida en manifiesto: ${relPath || '(sin path)'}`);
        verifiedFiles.push({
          path: relPath || null,
          expected,
          actual: null,
          ok: false,
        });
        continue;
      }
      if (!SHA256_RE.test(expected)) {
        errors.push(`sha256 inválido en manifiesto para ${relPath}`);
        verifiedFiles.push({
          path: normalizeRel(relPath),
          expected,
          actual: null,
          ok: false,
        });
        continue;
      }
      const source = findManifestFile(relPath, files);
      if (!source) {
        errors.push(`archivo de evidencia ausente: ${relPath}`);
        verifiedFiles.push({
          path: normalizeRel(relPath),
          expected,
          actual: null,
          ok: false,
        });
        continue;
      }
      const actual = sha256File(source);
      const ok = actual === expected;
      if (!ok) {
        errors.push(
          `SHA-256 mismatch para ${relPath}: esperado ${expected}, actual ${actual}`
        );
      }
      verifiedFiles.push({ path: normalizeRel(relPath), expected, actual, ok });
      if (ok) toCopy.push({ relPath: normalizeRel(relPath), source });
    }
  }

  const verifiedSources = new Set(toCopy.map((item) => item.source));
  const additionalFiles = [];
  const outRoot = outDir ? path.resolve(outDir) : null;
  for (const [rel, abs] of files.entries()) {
    if (verifiedSources.has(abs)) continue;
    if (manifestPath && path.resolve(abs) === path.resolve(manifestPath))
      continue;
    if (!isSafeRelative(rel)) continue;
    additionalFiles.push({ path: rel, source: abs, sha256: sha256File(abs) });
  }

  let verdict = errors.length === 0 ? 'PASS' : 'FAIL';

  if (verdict === 'PASS' && outRoot) {
    const copyOne = (relPath, source, expected) => {
      const target = path.resolve(outRoot, relPath);
      if (target !== outRoot && !target.startsWith(`${outRoot}${path.sep}`)) {
        errors.push(`ruta de salida inválida: ${relPath}`);
        return false;
      }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(source, target);
      const actual = sha256File(target);
      if (actual !== expected) {
        errors.push(
          `SHA-256 mismatch tras copiar ${relPath}: esperado ${expected}, actual ${actual}`
        );
        return false;
      }
      return true;
    };
    for (const item of toCopy) {
      copyOne(
        item.relPath,
        item.source,
        verifiedFiles.find((entry) => entry.path === item.relPath)?.expected
      );
    }
    for (const item of additionalFiles) {
      copyOne(item.path, item.source, item.sha256);
    }
    if (manifestSha256 && manifestPath) {
      fs.mkdirSync(outRoot, { recursive: true });
      fs.copyFileSync(
        path.resolve(manifestPath),
        path.join(outRoot, 'evidence-manifest.json')
      );
    }
    if (errors.length > 0) verdict = 'FAIL';
  }

  const record = {
    version: 1,
    kind: 'stage9-evidence-archive',
    generatedAt,
    verdict,
    commitSha: manifestDoc?.commitSha ?? null,
    imageDigest: manifestDoc?.imageDigest ?? null,
    runId: manifestDoc?.runId ?? null,
    environment: manifestDoc?.environment ?? null,
    sourceManifest: {
      file: manifestPath ? path.basename(manifestPath) : null,
      sha256: manifestSha256,
    },
    verifiedFiles,
    additionalFiles: additionalFiles.map(({ path: filePath, sha256 }) => ({
      path: filePath,
      sha256,
    })),
    errors,
    signatureDeferredTo:
      'Stage 5/10 (cosign/Rekor) — SHA-256 only provides tamper-evidence',
    retentionPolicy: {
      minimumMonths: 12,
      basis: 'PCI DSS 11.4.1 (pentest report retention >= 12 months)',
      durableExport:
        'Stage 11/infrastructure (7-year store) — outside this change',
    },
  };

  const archiveManifestPath = outRoot
    ? writeArchiveManifest(outRoot, record)
    : null;

  return { verdict, errors, record, archiveManifestPath };
}

function parseArgs(argv) {
  const args = { input: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      if (key === 'input') args.input.push(value);
      else args[key] = value;
      i += 1;
    } else {
      args[key] = 'true';
    }
  }
  return args;
}

function runCli(argv) {
  const args = parseArgs(argv);
  if (!args.manifest || !args.out) {
    console.error('✖ --manifest y --out son obligatorios');
    return 2;
  }
  const result = archiveEvidence({
    manifestPath: args.manifest,
    inputDirs: args.input,
    outDir: args.out,
  });

  if (result.verdict === 'PASS') {
    console.log(
      `✅ Evidence archive PASS: ${result.record.verifiedFiles.length} archivos verificados, ${result.record.additionalFiles.length} adicionales → ${result.archiveManifestPath}`
    );
    return 0;
  }
  console.error('❌ Evidence archive FAIL (fail-closed):');
  for (const error of result.errors) console.error(`   ${error}`);
  if (result.archiveManifestPath) {
    console.error(`   record=${result.archiveManifestPath}`);
  }
  return 1;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
