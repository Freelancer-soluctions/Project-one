#!/usr/bin/env node

// ============================================================================
// verify-transfer-digest.mjs — gate de determinismo del paquete de traspaso
// (change `ci-build-transfer-package`)
// ============================================================================
// Dos modos, ambos fail-closed:
//
//  1. DETERMINISMO (Stage 3, push/merge_group): compara el `docker save` que
//     viaja en el paquete con lo que realmente se publicó en el registry.
//       --index-json            JSON de `docker buildx imagetools inspect
//                               <image>@<indexDigest> --format '{{json .Manifest}}'`
//       --platform-json         JSON del manifiesto linux/amd64 (mismo comando
//                               contra `<image>@<platformDigest>`)
//       --tar-config-digest     `sha256:<manifest.json[0].Config>` del tar
//       --index-digest          (opcional) digest del índice esperado
//
//     La comparación es de CONTENIDO (config digest), no de bytes de
//     manifiesto: un `docker save` no contiene el manifiesto OCI, así que su
//     "platform digest" no existe. El config digest cubre `rootfs.diff_ids`
//     (cadena de capas) + config, que es exactamente lo que se construyó.
//
//  2. PAQUETE (Stage 5): compara el `platformDigest` registrado por Stage 3
//     con el que reporta el registry AHORA (platform-a-platform) y ata el TAR
//     que se va a desplegar a la imagen atestada (config digest del tar ==
//     config digest del manifiesto de plataforma). Sin este segundo chequeo,
//     Stage 5 podía atestiguar el registry y desplegar otro tar.
//       --package-manifest      digest-manifest.json del artifact
//       --index-json            JSON del índice actual
//       --platform-json         JSON del manifiesto linux/amd64 actual
//       --tar-config-digest     config digest del tar del paquete
//
// Uso:
//   node scripts/ci/verify-transfer-digest.mjs --index-json index.json \
//     --platform-json platform.json --tar-config-digest sha256:... --platform linux/amd64
//   node scripts/ci/verify-transfer-digest.mjs --package-manifest digest-manifest.json \
//     --index-json index.json --platform-json platform.json \
//     --tar-config-digest sha256:... --platform linux/amd64
// ============================================================================

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/;

export function isDigest(value) {
  return typeof value === 'string' && DIGEST_PATTERN.test(value);
}

function parsePlatform(platform) {
  const [os, architecture, variant] = String(platform).split('/');
  if (!os || !architecture) return null;
  return { os, architecture, variant: variant || undefined };
}

/**
 * Selecciona el descriptor del manifiesto de una plataforma en un índice OCI.
 * Ignora las entradas de atestaciones (`platform.os/architecture` unknown).
 * @param {unknown} indexManifest
 * @param {string} platform - `os/arch[/variant]`
 * @returns {{ digest?: string, error?: string }}
 */
export function selectPlatformDigest(indexManifest, platform = 'linux/amd64') {
  const wanted = parsePlatform(platform);
  if (!wanted) {
    return { error: `plataforma inválida: "${platform}" (esperado os/arch)` };
  }

  if (!indexManifest || typeof indexManifest !== 'object') {
    return { error: 'el índice del registry no es un objeto JSON' };
  }

  const manifests = Array.isArray(indexManifest.manifests)
    ? indexManifest.manifests
    : null;

  if (!manifests) {
    // Manifiesto único (single-platform): su propio digest no está en el JSON.
    return {
      error:
        'el registry devolvió un manifiesto único, no un índice: no se puede resolver la plataforma (¿build sin provenance/sbom?)',
    };
  }

  const match = manifests.find((entry) => {
    const entryPlatform = entry && entry.platform;
    if (!entryPlatform || typeof entryPlatform !== 'object') return false;
    if (entryPlatform.os !== wanted.os) return false;
    if (entryPlatform.architecture !== wanted.architecture) return false;
    if (wanted.variant && entryPlatform.variant !== wanted.variant)
      return false;
    return true;
  });

  if (!match || !isDigest(match.digest)) {
    return { error: `el índice no contiene un manifiesto para ${platform}` };
  }

  return { digest: match.digest };
}

/**
 * Gate de determinismo Stage 3: tar (config digest) vs registry (config del
 * manifiesto de plataforma).
 * @param {object} input
 * @returns {{ ok: boolean, errors: string[], platformDigest: string | null, registryConfigDigest: string | null }}
 */
export function verifyDeterminism(input) {
  const errors = [];
  const platform = input.platform ?? 'linux/amd64';

  const selected = selectPlatformDigest(input.indexManifest, platform);
  if (selected.error) errors.push(selected.error);

  // Fail-closed: si se espera un digest del push, el índice inspeccionado DEBE
  // exponer el suyo. Omitir la comprobación cuando falta `.digest` convertía
  // una respuesta inesperada de buildx en un gate silenciosamente más débil.
  const expectedIndexDigest = input.expectedIndexDigest ?? null;
  if (expectedIndexDigest !== null) {
    const inspectedIndexDigest =
      input.indexManifest && isDigest(input.indexManifest.digest)
        ? input.indexManifest.digest
        : null;

    if (!isDigest(expectedIndexDigest)) {
      errors.push(
        `indexDigest esperado inválido: "${String(expectedIndexDigest)}"`
      );
    } else if (!inspectedIndexDigest) {
      errors.push(
        'el índice inspeccionado no expone un digest válido: no se puede verificar que sea el del push'
      );
    } else if (inspectedIndexDigest !== expectedIndexDigest) {
      errors.push(
        `el índice inspeccionado (${inspectedIndexDigest}) no es el digest del push (${expectedIndexDigest})`
      );
    }
  }

  const registryConfigDigest =
    input.platformManifest &&
    input.platformManifest.config &&
    typeof input.platformManifest.config === 'object'
      ? input.platformManifest.config.digest
      : null;

  if (!isDigest(registryConfigDigest)) {
    errors.push(
      'el manifiesto de plataforma del registry no expone config.digest'
    );
  }
  if (!isDigest(input.tarConfigDigest)) {
    errors.push(
      `tarConfigDigest inválido o ausente: "${input.tarConfigDigest ?? ''}"`
    );
  }
  if (
    isDigest(registryConfigDigest) &&
    isDigest(input.tarConfigDigest) &&
    registryConfigDigest !== input.tarConfigDigest
  ) {
    errors.push(
      `el tar transportado NO es la imagen publicada: tar config=${input.tarConfigDigest} registry config=${registryConfigDigest}`
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    platformDigest: selected.digest ?? null,
    registryConfigDigest,
  };
}

/**
 * Gate Stage 5: el `platformDigest` que registró Stage 3 debe coincidir con el
 * manifiesto de plataforma que el registry reporta ahora, y el config digest
 * del tar que se despliega debe ser el de esa imagen atestada.
 * @param {object} input
 * @returns {{ ok: boolean, errors: string[], platformDigest: string | null, registryConfigDigest: string | null }}
 */
export function verifyPackageManifest(input) {
  const errors = [];
  const platform = input.platform ?? 'linux/amd64';
  const pkg = input.packageManifest;

  if (!pkg || typeof pkg !== 'object') {
    return {
      ok: false,
      errors: ['digest-manifest.json ausente o inválido'],
      platformDigest: null,
      registryConfigDigest: null,
    };
  }
  if (pkg.partial === true) {
    errors.push(
      'digest-manifest.json es parcial (generado en PR): no hay platformDigest que verificar'
    );
  }
  if (!isDigest(pkg.platformDigest)) {
    errors.push(
      `el manifiesto no registra un platformDigest válido: "${pkg.platformDigest ?? ''}"`
    );
  }

  const selected = selectPlatformDigest(input.indexManifest, platform);
  if (selected.error) errors.push(selected.error);

  if (
    isDigest(pkg.platformDigest) &&
    selected.digest &&
    pkg.platformDigest !== selected.digest
  ) {
    errors.push(
      `digest mismatch: Stage 3 registró ${pkg.platformDigest}, el registry reporta ${selected.digest} (posible sustitución de imagen entre stages)`
    );
  }

  // Binding tar ↔ digest atestado: el manifiesto JSON no está firmado y el
  // deploy carga el tar, no el registry. Sin esto, `gh attestation verify`
  // podría pasar para una imagen distinta de la que se despliega.
  const registryConfigDigest =
    input.platformManifest &&
    input.platformManifest.config &&
    typeof input.platformManifest.config === 'object'
      ? input.platformManifest.config.digest
      : null;

  if (!isDigest(registryConfigDigest)) {
    errors.push(
      'el manifiesto de plataforma del registry no expone config.digest'
    );
  }
  if (!isDigest(input.tarConfigDigest)) {
    errors.push(
      `tarConfigDigest inválido o ausente: "${input.tarConfigDigest ?? ''}"`
    );
  }
  if (
    isDigest(registryConfigDigest) &&
    isDigest(input.tarConfigDigest) &&
    registryConfigDigest !== input.tarConfigDigest
  ) {
    errors.push(
      `el tar del paquete NO es la imagen atestada: tar config=${input.tarConfigDigest} registry config=${registryConfigDigest}`
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    platformDigest: selected.digest ?? null,
    registryConfigDigest,
  };
}

function readJson(filePath, label) {
  try {
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (error) {
    console.error(`❌ No se pudo leer ${label}: ${filePath}`);
    console.error(`   ${error.message}`);
    process.exit(1);
  }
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
  const platform = args.platform || 'linux/amd64';

  if (!args['index-json']) {
    console.error(
      'Usage: node scripts/ci/verify-transfer-digest.mjs --index-json <file> [--platform-json <file> --tar-config-digest <digest>] [--package-manifest <file>] [--platform linux/amd64]'
    );
    process.exit(1);
  }

  const indexManifest = readJson(args['index-json'], 'el índice del registry');

  // Modo resolución: imprime el digest del manifiesto de plataforma y sale.
  // Lo usa el workflow para pedir el manifiesto concreto al registry.
  if (!args['package-manifest'] && !args['platform-json']) {
    const selected = selectPlatformDigest(indexManifest, platform);
    if (selected.error) {
      console.error(`❌ ${selected.error}`);
      process.exit(1);
    }
    console.log(selected.digest);
    return;
  }

  const result = args['package-manifest']
    ? verifyPackageManifest({
        packageManifest: readJson(
          args['package-manifest'],
          'digest-manifest.json'
        ),
        indexManifest,
        platformManifest: args['platform-json']
          ? readJson(args['platform-json'], 'el manifiesto de plataforma')
          : null,
        tarConfigDigest: args['tar-config-digest'],
        platform,
      })
    : verifyDeterminism({
        indexManifest,
        platformManifest: args['platform-json']
          ? readJson(args['platform-json'], 'el manifiesto de plataforma')
          : null,
        tarConfigDigest: args['tar-config-digest'],
        expectedIndexDigest: args['index-digest'],
        platform,
      });

  if (!result.ok) {
    console.error(
      '❌ Gate de digest del paquete de traspaso FALLIDO (fail-closed):'
    );
    for (const error of result.errors) console.error(`  - ${error}`);
    process.exit(1);
  }

  console.log(`✅ Gate de digest OK: platformDigest=${result.platformDigest}`);
  if (args['platform-json']) {
    console.log(`   tar config digest == registry config digest (${platform})`);
  }
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  main();
}
