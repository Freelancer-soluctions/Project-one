#!/usr/bin/env node

// ============================================================================
// transfer-package-manifest.mjs — manifiesto de digest del paquete de traspaso
// (change `ci-build-transfer-package`)
// ============================================================================
// Ensambla el contrato entre Stage 3 (build/scan) y Stage 5 (promoción):
// `digest-manifest.json`. Registra QUÉ digest se escaneó/transportó y vincula
// los artefactos que viajan junto a la imagen (SBOM e informe del scan) por su
// SHA-256, para detectar tampering del paquete.
//
// Campos:
//   indexDigest      digest del índice publicado (`steps.push.outputs.digest`).
//                    Con `provenance`/`sbom` activos buildx publica un índice,
//                    así que este digest NO es el de plataforma.
//   platformDigest   digest del manifiesto linux/amd64 del índice publicado.
//                    Obligatorio en push; `null` en PR (no hay push).
//   tarConfigDigest  digest del blob de configuración del tar (`manifest.json`
//                    → `[0].Config`), leído del `docker save`. Es lo único que
//                    un tar puede aportar de forma reproducible; el digest de
//                    manifiesto no existe dentro de un `docker save`.
//   candidateTag     tag del candidate-registry en GHCR
//                    (`candidate-sha-<short>`) que publica Stage 3. Es la
//                    fuente de verdad de la imagen; Stage 5 promueve por
//                    digest desde ese tag (change
//                    `ci-stage5-candidate-registry`).
//   sbom / scanReport `{ file, sha256 }` o `null` si el artefacto no viaja
//                    (p.ej. scan en PR, donde `trivy` no corre).
//   partial          true si falta indexDigest o platformDigest (solo PR).
//
// Uso:
//   node scripts/ci/transfer-package-manifest.mjs \
//     --index-digest sha256:... --platform-digest sha256:... \
//     --tar-config-digest sha256:... --commit-sha <sha> --image <repo> \
//     --event push --trivy-version 0.70.0 --syft-version <ver|embedded-in-buildx> \
//     --sbom sbom.cdx.json --scan-report trivy-vuln.json --out digest-manifest.json
// ============================================================================

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { candidateTag } from './candidate-promotion.mjs';

export const UNKNOWN_VERSION = 'unknown';

const DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/;

export function isDigest(value) {
  return typeof value === 'string' && DIGEST_PATTERN.test(value);
}

/**
 * SHA-256 de un fichero (hex), o `null` si no se puede leer.
 * @param {string | null | undefined} filePath
 * @returns {{ file: string, sha256: string } | null}
 */
export function hashFile(filePath) {
  if (!filePath) return null;
  try {
    const content = readFileSync(filePath);
    return {
      file: filePath.split(/[\\/]/).pop(),
      sha256: createHash('sha256').update(content).digest('hex'),
    };
  } catch {
    return null;
  }
}

/**
 * Versión de Trivy declarada por el propio SBOM (CycloneDX):
 * `metadata.tools` en array (<= 1.4) o `{ components: [] }` (>= 1.5).
 * @param {string | null | undefined} filePath
 * @returns {string} versión detectada, o `unknown`
 */
export function detectTrivyVersion(filePath) {
  if (!filePath) return UNKNOWN_VERSION;
  try {
    const sbom = JSON.parse(readFileSync(filePath, 'utf8'));
    const tools = sbom?.metadata?.tools;
    const entries = Array.isArray(tools) ? tools : tools?.components;
    if (!Array.isArray(entries)) return UNKNOWN_VERSION;
    const trivy = entries.find(
      (entry) =>
        entry && typeof entry.name === 'string' && /trivy/i.test(entry.name)
    );
    return typeof trivy?.version === 'string' && trivy.version.trim() !== ''
      ? trivy.version
      : UNKNOWN_VERSION;
  } catch {
    return UNKNOWN_VERSION;
  }
}

/**
 * Construye el manifiesto. No lanza: devuelve `{ manifest, errors }` para que
 * el CLI decida el exit code y los tests puedan afirmar sobre los errores.
 * @param {object} input
 * @returns {{ manifest: object, errors: string[] }}
 */
export function buildTransferManifest(input) {
  const errors = [];

  const indexDigest = input.indexDigest || null;
  const platformDigest = input.platformDigest || null;

  if (indexDigest !== null && !isDigest(indexDigest)) {
    errors.push(`indexDigest inválido: "${indexDigest}"`);
  }
  if (platformDigest !== null && !isDigest(platformDigest)) {
    errors.push(`platformDigest inválido: "${platformDigest}"`);
  }
  if (input.tarConfigDigest && !isDigest(input.tarConfigDigest)) {
    errors.push(`tarConfigDigest inválido: "${input.tarConfigDigest}"`);
  }
  if (!input.tarConfigDigest) {
    errors.push(
      'tarConfigDigest es obligatorio (se lee de manifest.json del tar)'
    );
  }
  if (!input.commitSha) {
    errors.push('commitSha es obligatorio');
  }

  const isPush = input.event !== 'pull_request';
  if (isPush && (!indexDigest || !platformDigest)) {
    errors.push(
      'en push/merge_group indexDigest y platformDigest son obligatorios (no hay manifiesto parcial)'
    );
  }

  const manifest = {
    schemaVersion: 1,
    partial: !indexDigest || !platformDigest,
    event: input.event ?? 'unknown',
    image: input.image ?? null,
    commitSha: input.commitSha ?? null,
    timestamp: input.timestamp ?? new Date().toISOString(),
    indexDigest,
    platformDigest,
    platform: input.platform ?? 'linux/amd64',
    tarConfigDigest: input.tarConfigDigest ?? null,
    candidateTag:
      input.candidateTag ??
      (input.commitSha ? candidateTag(input.commitSha) : null),
    tools: {
      trivy:
        input.trivyVersion ||
        detectTrivyVersion(input.sbomPath) ||
        UNKNOWN_VERSION,
      syft: input.syftVersion ?? UNKNOWN_VERSION,
    },
    sbom: hashFile(input.sbomPath),
    scanReport: hashFile(input.scanReportPath),
  };

  return { manifest, errors };
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) {
      args[key] = '';
    } else {
      args[key] = value;
      i += 1;
    }
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!args.out) {
    console.error(
      'Usage: node scripts/ci/transfer-package-manifest.mjs --commit-sha <sha> --tar-config-digest <digest> --out <file> [--candidate-tag ...] [--index-digest ...] [--platform-digest ...] [--sbom ...] [--scan-report ...]'
    );
    process.exit(1);
  }

  const { manifest, errors } = buildTransferManifest({
    indexDigest: args['index-digest'],
    platformDigest: args['platform-digest'],
    tarConfigDigest: args['tar-config-digest'],
    candidateTag: args['candidate-tag'],
    commitSha: args['commit-sha'],
    timestamp: args.timestamp,
    image: args.image,
    event: args.event,
    platform: args.platform,
    trivyVersion: args['trivy-version'],
    syftVersion: args['syft-version'],
    sbomPath: args.sbom,
    scanReportPath: args['scan-report'],
  });

  if (errors.length > 0) {
    console.error('❌ Manifiesto de digest inválido:');
    for (const error of errors) console.error(`  - ${error}`);
    process.exit(1);
  }

  writeFileSync(args.out, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`✅ digest-manifest.json escrito en ${args.out}`);
  console.log(JSON.stringify(manifest, null, 2));
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  main();
}
