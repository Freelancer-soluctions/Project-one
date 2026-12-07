#!/usr/bin/env node

// ============================================================================
// tar-config-digest.mjs — config digest de un `docker save` SIN daemon
// (change `ci-build-transfer-package`)
// ============================================================================
// `docker save`/`type=docker` escribe un `manifest.json` cuyo `[0].Config`
// apunta al blob de configuración. El formato de ese campo NO es estable:
//
//   - Docker moderno (OCI layout, >=25):  `blobs/sha256/<hex>`
//   - Docker clásico:                     `<hex>.json`
//   - Variantes con prefijo:              `sha256:<hex>.json`
//
// Este script normaliza las tres formas a `sha256:<hex>` y valida que el hex
// tenga 64 caracteres. Stage 3 (build.yml) y Stage 5 (deploy.yml) lo usan para
// comparar el MISMO contenido; centralizar el parseo evita que un cambio de
// formato en un solo sitio desactive el gate.
//
// Solo lee el tar (no extrae a disco, no necesita `tar`, no necesita daemon):
// recorre las cabeceras POSIX de 512 bytes hasta encontrar `manifest.json`.
//
// Uso:
//   node scripts/ci/tar-config-digest.mjs --tar server-image.tar
//   → sha256:<64 hex>
// ============================================================================

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const BLOCK = 512;
const HEX_PATTERN = /^[0-9a-f]{64}$/;

function readString(buffer, start, length) {
  const slice = buffer.subarray(start, start + length);
  const end = slice.indexOf(0);
  return slice.subarray(0, end === -1 ? slice.length : end).toString('utf8');
}

/**
 * Normaliza `manifest.json[0].Config` a `sha256:<hex>`.
 * @param {unknown} value
 * @returns {string | null}
 */
export function normalizeConfigEntry(value) {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim().replace(/\.json$/i, '');
  const hex = cleaned
    .split(/[\\/:]/)
    .pop()
    ?.toLowerCase();
  return HEX_PATTERN.test(hex ?? '') ? `sha256:${hex}` : null;
}

/**
 * Devuelve el contenido de un miembro regular del tar, o `null`.
 * @param {Buffer} buffer
 * @param {string} memberName
 * @returns {Buffer | null}
 */
export function findTarMember(buffer, memberName) {
  const target = memberName.replace(/^\.\//, '');
  let offset = 0;

  while (offset + BLOCK <= buffer.length) {
    const name = readString(buffer, offset, 100).replace(/^\.\//, '');
    // Dos bloques de ceros marcan el final del archivo.
    if (name === '') return null;

    const sizeField = readString(buffer, offset + 124, 12).trim();
    const size = sizeField === '' ? 0 : Number.parseInt(sizeField, 8);
    if (!Number.isInteger(size) || size < 0) return null;

    const typeflag = buffer[offset + 156];
    const isRegularFile = typeflag === 0 || typeflag === 0x30; // '\0' o '0'

    if (name === target && isRegularFile) {
      const start = offset + BLOCK;
      const end = start + size;
      return end <= buffer.length ? buffer.subarray(start, end) : null;
    }

    offset += BLOCK + Math.ceil(size / BLOCK) * BLOCK;
  }

  return null;
}

/**
 * @param {Buffer} buffer - contenido del tar de `docker save`
 * @returns {{ digest?: string, error?: string }}
 */
export function tarConfigDigest(buffer) {
  if (!Buffer.isBuffer(buffer)) {
    return { error: 'el contenido del tar no es un Buffer' };
  }

  const manifestBytes = findTarMember(buffer, 'manifest.json');
  if (!manifestBytes) {
    return {
      error: 'el tar no contiene manifest.json (¿no es un docker save?)',
    };
  }

  let manifest;
  try {
    manifest = JSON.parse(manifestBytes.toString('utf8'));
  } catch {
    return { error: 'manifest.json no es JSON válido' };
  }

  const entry = Array.isArray(manifest) ? manifest[0] : null;
  const rawConfig = entry?.Config;
  const digest = normalizeConfigEntry(rawConfig);
  if (!digest) {
    return {
      error: `Config inválido en manifest.json[0]: "${String(rawConfig ?? '')}"`,
    };
  }

  return { digest };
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

  if (!args.tar) {
    console.error(
      'Usage: node scripts/ci/tar-config-digest.mjs --tar <server-image.tar>'
    );
    process.exit(1);
  }

  let buffer;
  try {
    buffer = readFileSync(args.tar);
  } catch (error) {
    console.error(`❌ No se pudo leer el tar: ${args.tar}`);
    console.error(`   ${error.message}`);
    process.exit(1);
  }

  const { digest, error } = tarConfigDigest(buffer);
  if (error) {
    console.error(`❌ ${error}`);
    process.exit(1);
  }

  console.log(digest);
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  main();
}
