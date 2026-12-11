#!/usr/bin/env node

// ============================================================================
// published-digest-verify.mjs — verificación post-push de Stage 5
// (change `ci-stage5-publish-gate`)
// ============================================================================
// Stage 5 publica la imagen del paquete de traspaso y después comprueba que el
// TAG publicado apunta a la MISMA imagen que se escaneó y verificó en Stage 3.
//
// La comprobación es por TAG y por config digest, no por digest self-reference
// (`image@<digest>` siempre devuelve ese digest: sería tautológica):
//   - se pide el manifiesto del tag publicado (`crane manifest` /
//     `docker buildx imagetools inspect --format '{{json .Manifest}}'`),
//   - su `config.digest` debe ser el `tarConfigDigest` del
//     `digest-manifest.json` (la imagen que viajó en el tar verificado),
//   - el manifiesto debe ser de plataforma única (no un índice): `publish`
//     promueve una sola plataforma, así que un índice significa que el tag fue
//     sobrescrito por otra publicación multi-plataforma,
//   - opcionalmente, su `digest` debe coincidir con el que produjo `publish`
//     (detecta una sobrescritura del tag entre `publish` y `digest-gate`).
//
// Fail-closed: cualquier dato ausente o ilegible es un fallo, nunca un pase.
//
// Uso:
//   node scripts/ci/published-digest-verify.mjs \
//     --manifest-json published-manifest.json \
//     --expected-config-digest sha256:... \
//     [--expected-digest sha256:...] [--expected-tag sha-<short>]
//
// Salida (éxito): el digest del manifiesto publicado por stdout, para que el
// workflow lo exponga como `outputs.digest`.
// ============================================================================

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/;

/** Media types de índice / lista de manifiestos (no son una imagen única). */
const INDEX_MEDIA_TYPES = new Set([
  'application/vnd.oci.image.index.v1+json',
  'application/vnd.docker.distribution.manifest.list.v2+json',
]);

export function isDigest(value) {
  return typeof value === 'string' && DIGEST_PATTERN.test(value);
}

/**
 * Verifica que el manifiesto del tag publicado corresponda a la imagen
 * verificada en Stage 3.
 *
 * @param {object} input
 * @param {unknown} input.publishedManifest JSON del manifiesto del tag publicado
 * @param {string} input.expectedConfigDigest `tarConfigDigest` del paquete
 * @param {string} [input.expectedDigest] digest que produjo `publish`
 * @param {string} [input.expectedTag] tag publicado (solo para el mensaje)
 * @returns {{ ok: boolean, errors: string[], digest: string | null, configDigest: string | null }}
 */
export function verifyPublishedDigest({
  publishedManifest,
  expectedConfigDigest,
  expectedDigest = null,
  expectedTag = null,
}) {
  const errors = [];
  const tagLabel = expectedTag ? `:${expectedTag}` : '';

  if (!publishedManifest || typeof publishedManifest !== 'object') {
    return {
      ok: false,
      errors: [`el manifiesto publicado${tagLabel} no es un objeto JSON`],
      digest: null,
      configDigest: null,
    };
  }

  if (
    INDEX_MEDIA_TYPES.has(publishedManifest.mediaType) ||
    Array.isArray(publishedManifest.manifests)
  ) {
    errors.push(
      `el tag publicado${tagLabel} apunta a un ÍNDICE, no a la imagen de plataforma única que se verificó en Stage 3 (posible sobrescritura del tag)`
    );
  }

  const configDigest =
    publishedManifest.config && typeof publishedManifest.config === 'object'
      ? publishedManifest.config.digest
      : null;

  if (!isDigest(configDigest)) {
    errors.push(
      `el manifiesto publicado${tagLabel} no expone un config.digest válido: "${String(configDigest)}"`
    );
  }
  if (!isDigest(expectedConfigDigest)) {
    errors.push(
      `expectedConfigDigest inválido o ausente: "${String(expectedConfigDigest)}"`
    );
  }
  if (
    isDigest(configDigest) &&
    isDigest(expectedConfigDigest) &&
    configDigest !== expectedConfigDigest
  ) {
    errors.push(
      `DIGEST MISMATCH: el tag publicado${tagLabel} apunta a config=${configDigest}, la imagen verificada es config=${expectedConfigDigest}`
    );
  }

  const publishedDigest = isDigest(publishedManifest.digest)
    ? publishedManifest.digest
    : null;

  if (expectedDigest !== null) {
    if (!isDigest(expectedDigest)) {
      errors.push(`expectedDigest inválido: "${String(expectedDigest)}"`);
    } else if (publishedDigest && publishedDigest !== expectedDigest) {
      errors.push(
        `el tag publicado${tagLabel} cambió de digest (${expectedDigest} -> ${publishedDigest}): el tag fue sobrescrito`
      );
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    digest: publishedDigest,
    configDigest: isDigest(configDigest) ? configDigest : null,
  };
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

  if (!args['manifest-json'] || !args['expected-config-digest']) {
    console.error(
      'Usage: node scripts/ci/published-digest-verify.mjs --manifest-json <file> --expected-config-digest <digest> [--expected-digest <digest>] [--expected-tag <tag>]'
    );
    process.exit(1);
  }

  let publishedManifest;
  try {
    publishedManifest = JSON.parse(readFileSync(args['manifest-json'], 'utf8'));
  } catch (error) {
    console.error(
      `❌ No se pudo leer el manifiesto publicado (${args['manifest-json']}): ${error.message}`
    );
    process.exit(1);
  }

  const result = verifyPublishedDigest({
    publishedManifest,
    expectedConfigDigest: args['expected-config-digest'],
    expectedDigest: args['expected-digest'] || null,
    expectedTag: args['expected-tag'] || null,
  });

  if (!result.ok) {
    console.error(
      '❌ Verificación post-push FALLIDA (fail-closed) — el tag publicado NO es la imagen verificada:'
    );
    for (const error of result.errors) console.error(`  - ${error}`);
    process.exit(1);
  }

  console.log(result.digest);
  console.error(
    `✅ Post-push OK: tag apunta a config=${result.configDigest} (imagen verificada)`
  );
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  main();
}
