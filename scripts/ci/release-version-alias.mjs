#!/usr/bin/env node

// ============================================================================
// release-version-alias.mjs — alias de versión en GHCR (change
// `ci-stage5-versioning`)
// ============================================================================
// semantic-release crea el tag de git `vX.Y.Z` (core, sin depender de
// `@semantic-release/git`) pero NO toca el registry. Este script crea los
// alias de versión de la imagen en el MISMO job:
//
//   imagen:sha-<short> (publicada por Stage 5) -> imagen:X.Y.Z + imagen:X.Y
//
// Se usa `docker buildx imagetools create -t <tag> <image>@<digest>`, que
// PROMUEVE por digest (registry-side, sin pull ni reconstrucción) y preserva
// el digest exacto. No requiere `crane` (no está en el toolchain de mise).
// El tag `sha-<short>` se deja intacto: es la referencia inmutable.
//
// Pre-releases (`X.Y.Z-beta.N`) solo reciben el alias exacto (nunca `X.Y`,
// que apuntaría a una versión inestable como "última estable").
//
// Fail-closed: después de cada alias se inspecciona el manifiesto del tag y se
// exige que su digest sea el publicado; un alias que no se puede verificar es
// un fallo del job.
//
// Uso:
//   node scripts/ci/release-version-alias.mjs \
//     --image ghcr.io/owner/repo --tag v1.4.2 --digest sha256:... [--dry-run]
// ============================================================================

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/;
const SEMVER_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;

export function isDigest(value) {
  return typeof value === 'string' && DIGEST_PATTERN.test(value);
}

/**
 * Parsea `vX.Y.Z` / `X.Y.Z` (con pre-release opcional).
 * @param {string} input
 * @returns {{ version: string, major: number, minor: number, patch: number, prerelease: string | null } | null}
 */
export function parseReleaseVersion(input) {
  const raw = String(input ?? '')
    .trim()
    .replace(/^v/i, '');
  const match = SEMVER_PATTERN.exec(raw);
  if (!match) return null;
  const [, major, minor, patch, prerelease] = match;
  return {
    version: raw,
    major: Number(major),
    minor: Number(minor),
    patch: Number(patch),
    prerelease: prerelease ?? null,
  };
}

/**
 * Tags de imagen que un release debe crear en el registry.
 * Pre-release: solo la versión exacta. Release estable: `X.Y.Z` + `X.Y`.
 * @param {string} input tag de git (`vX.Y.Z`) o versión
 * @returns {string[]} vacío si la versión no es semver
 */
export function releaseAliasTags(input) {
  const parsed = parseReleaseVersion(input);
  if (!parsed) return [];
  if (parsed.prerelease) return [`${parsed.version}`];
  return [
    `${parsed.major}.${parsed.minor}.${parsed.patch}`,
    `${parsed.major}.${parsed.minor}`,
  ];
}

/**
 * Verifica que el manifiesto del tag alias apunte al digest publicado.
 * @param {unknown} manifestJson manifiesto del registry (`imagetools inspect`)
 * @param {string} expectedDigest digest publicado por Stage 5
 * @param {string} [alias]
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function verifyAliasDigest(manifestJson, expectedDigest, alias = '') {
  const errors = [];
  const label = alias ? `:${alias}` : '';

  if (!manifestJson || typeof manifestJson !== 'object') {
    errors.push(`el manifiesto del alias${label} no es un objeto JSON`);
  }
  if (!isDigest(expectedDigest)) {
    errors.push(
      `digest publicado inválido o ausente: "${expectedDigest ?? ''}"`
    );
  }

  const actual =
    manifestJson && typeof manifestJson === 'object'
      ? manifestJson.digest
      : null;

  if (!isDigest(actual)) {
    errors.push(
      `el alias${label} no expone un digest válido: "${actual ?? ''}"`
    );
  } else if (isDigest(expectedDigest) && actual !== expectedDigest) {
    errors.push(
      `el alias${label} apunta a ${actual}, el digest publicado es ${expectedDigest}`
    );
  }

  return { ok: errors.length === 0, errors };
}

function inspectManifest(image, tag) {
  const raw = execFileSync(
    'docker',
    [
      'buildx',
      'imagetools',
      'inspect',
      `${image}:${tag}`,
      '--format',
      '{{json .Manifest}}',
    ],
    { encoding: 'utf8' }
  );
  return JSON.parse(raw);
}

function createAlias(image, tag, digest, dryRun) {
  const args = [
    'buildx',
    'imagetools',
    'create',
    '-t',
    `${image}:${tag}`,
    `${image}@${digest}`,
  ];
  const command = `docker ${args.join(' ')}`;
  if (dryRun) {
    console.log(`[dry-run] ${command}`);
    return;
  }
  console.log(`> ${command}`);
  execFileSync('docker', args, { stdio: 'inherit' });
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = value;
      i += 1;
    }
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const image = args.image;
  const digest = args.digest;
  const tag = args.tag;
  const dryRun = args['dry-run'] === true;

  if (!image || !digest || !tag) {
    console.error(
      'Usage: node scripts/ci/release-version-alias.mjs --image <repo> --tag <vX.Y.Z> --digest <sha256:...> [--dry-run]'
    );
    process.exit(1);
  }

  if (!isDigest(digest)) {
    console.error(`❌ digest publicado inválido: "${digest}"`);
    process.exit(1);
  }

  const aliases = releaseAliasTags(tag);
  if (aliases.length === 0) {
    console.error(`❌ versión no válida: "${tag}" (se espera vX.Y.Z)`);
    process.exit(1);
  }

  console.log(`Imagen: ${image}@${digest}`);
  console.log(
    `Alias a crear: ${aliases.join(', ')}${dryRun ? ' (dry-run)' : ''}`
  );

  for (const alias of aliases) {
    createAlias(image, alias, digest, dryRun);
    if (dryRun) continue;

    const manifest = inspectManifest(image, alias);
    const result = verifyAliasDigest(manifest, digest, alias);
    if (!result.ok) {
      console.error('❌ Alias de versión NO verificable (fail-closed):');
      for (const error of result.errors) console.error(`  - ${error}`);
      process.exit(1);
    }
    console.log(`✅ ${image}:${alias} -> ${digest}`);
  }

  console.log(
    dryRun
      ? '✅ dry-run: no se creó ningún alias'
      : `✅ Alias de versión verificados: ${aliases.join(', ')}`
  );
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  main();
}
