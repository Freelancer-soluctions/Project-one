#!/usr/bin/env node

// ============================================================================
// candidate-promotion.mjs — promoción candidato→producción (change
// `ci-stage5-candidate-registry`)
// ============================================================================
// Stage 3 (`build.yml`) publica la imagen en GHCR bajo un tag de CANDIDATO
// derivado del commit corto:
//
//   ghcr.io/<repo>:candidate-sha-<short>
//
// Ese tag es la fuente de verdad de la imagen (no el tar del
// `transfer-package`): sobrevive a la retención de artifacts y no obliga a
// transferir un tar multi-GB. Stage 5 (`stage5-packaging.yml`) promueve por
// DIGEST el manifiesto de plataforma ya escaneado:
//
//   docker buildx imagetools create -t <image>:sha-<short> <image>@<platformDigest>
//
// El prefijo `candidate-` es deliberado: Stage 3 NO crea el tag de publicación
// `sha-<short>` (ese lo crea Stage 5 tras el digest-gate), así que un candidato
// nunca es confundible con una imagen publicada. `sha-<short>` a secas se
// reserva a producción.
//
// Este script aporta la parte verificable/testeable:
//   - `candidateTag(commitSha)`: deriva `candidate-sha-<7>` (o `null`).
//   - `verifyCandidateManifest(...)`: exige que el tag de candidato apunte HOY
//     al `indexDigest` registrado en `digest-manifest.json` (detección de
//     sobrescritura/reuso del tag corto antes de promover).
//
// Un mismatch es fail-closed: NO se cae al tar, porque un candidato con otro
// digest indica manipulación, no ausencia.
//
// Uso (verificación previa a la promoción):
//   node scripts/ci/candidate-promotion.mjs \
//     --manifest-json candidate-manifest.json \
//     --expected-digest sha256:... \
//     --tag candidate-sha-abc1234
// ============================================================================

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const COMMIT_SHA_PATTERN = /^[0-9a-f]{7,40}$/i;
const DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/;

/** Longitud del commit corto usado en los tags (`sha-<short>`). */
export const SHORT_SHA_LENGTH = 7;

export function isDigest(value) {
  return typeof value === 'string' && DIGEST_PATTERN.test(value);
}

/**
 * Tag de candidato para un commit: `candidate-sha-<7>`.
 * @param {unknown} commitSha
 * @returns {string | null} `null` si el SHA no es hexadecimal de 7–40 chars
 */
export function candidateTag(commitSha) {
  if (typeof commitSha !== 'string' || !COMMIT_SHA_PATTERN.test(commitSha)) {
    return null;
  }
  return `candidate-sha-${commitSha.slice(0, SHORT_SHA_LENGTH).toLowerCase()}`;
}

/**
 * Verifica que el manifiesto del tag de candidato sea el índice registrado en
 * Stage 3 (`indexDigest`). Compara el digest del manifiesto inspeccionado, no
 * `image@digest` (tautológico).
 *
 * @param {object} input
 * @param {unknown} input.candidateManifest JSON de `imagetools inspect`
 * @param {string} input.expectedDigest `indexDigest` del digest-manifest.json
 * @param {string} [input.tag] tag de candidato (solo para mensajes)
 * @returns {{ ok: boolean, errors: string[], digest: string | null }}
 */
export function verifyCandidateManifest({
  candidateManifest,
  expectedDigest,
  tag = null,
}) {
  const errors = [];
  const label = tag ? `:${tag}` : '';

  if (!candidateManifest || typeof candidateManifest !== 'object') {
    return {
      ok: false,
      errors: [`el manifiesto del candidato${label} no es un objeto JSON`],
      digest: null,
    };
  }

  const actual = isDigest(candidateManifest.digest)
    ? candidateManifest.digest
    : null;

  if (!isDigest(expectedDigest)) {
    errors.push(
      `indexDigest esperado inválido o ausente: "${String(expectedDigest)}"`
    );
  }
  if (!actual) {
    errors.push(
      `el candidato${label} no expone un digest válido: "${String(candidateManifest.digest)}"`
    );
  } else if (isDigest(expectedDigest) && actual !== expectedDigest) {
    errors.push(
      `CANDIDATE MISMATCH: el tag${label} apunta a ${actual}, el indexDigest escaneado es ${expectedDigest}`
    );
  }

  return { ok: errors.length === 0, errors, digest: actual };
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

  if (!args['manifest-json'] || !args['expected-digest']) {
    console.error(
      'Usage: node scripts/ci/candidate-promotion.mjs --manifest-json <file> --expected-digest <digest> [--tag <tag>]'
    );
    process.exit(1);
  }

  let candidateManifest;
  try {
    candidateManifest = JSON.parse(readFileSync(args['manifest-json'], 'utf8'));
  } catch (error) {
    console.error(
      `❌ No se pudo leer el manifiesto del candidato (${args['manifest-json']}): ${error.message}`
    );
    process.exit(1);
  }

  const result = verifyCandidateManifest({
    candidateManifest,
    expectedDigest: args['expected-digest'],
    tag: args.tag || null,
  });

  if (!result.ok) {
    console.error(
      '❌ Candidato NO verificable (fail-closed) — no se promueve:'
    );
    for (const error of result.errors) console.error(`  - ${error}`);
    process.exit(1);
  }

  console.log(result.digest);
  console.error(
    `✅ Candidato OK: ${args.tag || 'tag'} apunta al indexDigest escaneado`
  );
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  main();
}
