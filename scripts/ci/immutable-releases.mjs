#!/usr/bin/env node

// ============================================================================
// immutable-releases.mjs — habilitación y verificación de GitHub Immutable
// Releases (change `ci-stage5-immutable-releases`)
// ============================================================================
// GitHub Immutable Releases (GA 2025-10-28) bloquea el tag de una release
// publicada, auto-genera una attestation Sigstore y evita la reutilización del
// nombre del tag (resurrection protection). Es una capa ADICIONAL al ruleset de
// tags de `ci-stage5-tag-immutability`: el ruleset restringe actores, Immutable
// Releases bloquea el tag mientras la release exista, incluso para admins.
//
// REST API (requiere permiso "Administration: read" / "write"):
//   GET    /repos/{owner}/{repo}/immutable-releases  200 = on, 404 = off
//   PUT    /repos/{owner}/{repo}/immutable-releases  204 = on, 409 = ya on
//   DELETE /repos/{owner}/{repo}/immutable-releases  rollback
//
// IMPORTANTE: `GITHUB_TOKEN` NO puede recibir el scope `administration` (no es
// una clave válida de `permissions:` en Actions). El workflow usa un token
// admin-capable (PAT fine-grained con Administration: read, o token de una App
// con ese permiso) vía `IMMUTABLE_RELEASES_TOKEN`. Sin ese token el GET
// devuelve 401/403 y el resultado es "unknown" (warning, no fail).
//
// Uso:
//   node scripts/ci/immutable-releases.mjs --check [--fail-on-disabled]
//   node scripts/ci/immutable-releases.mjs --enable
//
// Salida: anotaciones `::warning::`/`::error::` de Actions y exit code.
// ============================================================================

import { pathToFileURL } from 'node:url';

const API_BASE = 'https://api.github.com';
const REPO_PATTERN = /^[^/\s]+\/[^/\s]+$/;

/**
 * Clasifica el status HTTP del endpoint de Immutable Releases.
 *
 * 200 → enabled; 404 → disabled; 401/403 → unknown (el token no puede leer
 * administración); cualquier otro → error.
 *
 * @param {number} status
 * @returns {'enabled' | 'disabled' | 'unknown' | 'error'}
 */
export function classifyImmutableReleasesStatus(status) {
  if (status === 200) return 'enabled';
  if (status === 404) return 'disabled';
  if (status === 401 || status === 403) return 'unknown';
  return 'error';
}

/**
 * Decide el resultado de un chequeo de Immutable Releases.
 *
 * Fail-closed solo cuando el estado es `disabled` y se pidió
 * `failOnDisabled` (cron). En PR-blocking checks se llama sin ese flag y el
 * resultado es warning. `unknown` nunca falla salvo `failOnUnknown` explícito.
 *
 * @param {object} input
 * @param {number} input.status status HTTP del GET
 * @param {boolean} [input.failOnDisabled]
 * @param {boolean} [input.failOnUnknown]
 * @returns {{state: string, level: 'info' | 'warning' | 'error', exitCode: number, message: string}}
 */
export function evaluateImmutableReleases({
  status,
  failOnDisabled = false,
  failOnUnknown = false,
} = {}) {
  const state = classifyImmutableReleasesStatus(status);

  if (state === 'enabled') {
    return {
      state,
      level: 'info',
      exitCode: 0,
      message: 'Immutable Releases está habilitado.',
    };
  }

  if (state === 'disabled') {
    const level = failOnDisabled ? 'error' : 'warning';
    return {
      state,
      level,
      exitCode: failOnDisabled ? 1 : 0,
      message:
        'Immutable Releases está DESHABILITADO (GET devolvió 404). Habilítalo con ' +
        '`node scripts/ci/immutable-releases.mjs --enable` o en Settings → General → Releases.',
    };
  }

  if (state === 'unknown') {
    const level = failOnUnknown ? 'error' : 'warning';
    return {
      state,
      level,
      exitCode: failOnUnknown ? 1 : 0,
      message:
        `No se pudo verificar Immutable Releases (HTTP ${status}). El token no tiene ` +
        'permiso Administration:read. Configura el secret IMMUTABLE_RELEASES_TOKEN ' +
        '(fine-grained PAT o App con Administration: read).',
    };
  }

  return {
    state,
    level: 'error',
    exitCode: 1,
    message: `Respuesta inesperada de Immutable Releases: HTTP ${status}.`,
  };
}

/**
 * Llama al endpoint de Immutable Releases.
 *
 * @param {object} input
 * @param {string} input.repo `owner/repo`
 * @param {string} input.token token con Administration read/write
 * @param {'GET' | 'PUT' | 'DELETE'} [input.method]
 * @param {typeof fetch} [input.fetchImpl]
 * @returns {Promise<{status: number, body: unknown}>}
 */
export async function requestImmutableReleases({
  repo,
  token,
  method = 'GET',
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!REPO_PATTERN.test(String(repo ?? ''))) {
    throw new Error(`repo inválido: "${repo}" (formato owner/repo)`);
  }
  if (!token) {
    throw new Error('falta el token (IMMUTABLE_RELEASES_TOKEN o GITHUB_TOKEN)');
  }

  const [owner, name] = repo.split('/');
  const url = `${API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/immutable-releases`;

  const response = await fetchImpl(url, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'project-one-ci-immutable-releases',
    },
  });

  const text = await response.text();
  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }

  return { status: response.status, body };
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

function printAnnotation(level, message) {
  if (level === 'info') {
    console.log(`Immutable Releases: ${message}`);
    return;
  }
  console.log(`::${level} title=immutable-releases::${message}`);
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const args = parseArgs(argv);

  if (args.help || args.h) {
    console.log(
      'Usage: node scripts/ci/immutable-releases.mjs [--check|--enable] ' +
        '[--fail-on-disabled] [--fail-on-unknown] [--repo <owner/repo>] [--token <token>]'
    );
    return 0;
  }

  const repo = args.repo ?? env.GITHUB_REPOSITORY;
  const token =
    args.token ??
    env.IMMUTABLE_RELEASES_TOKEN ??
    env.GITHUB_TOKEN ??
    env.GH_TOKEN;

  if (!REPO_PATTERN.test(String(repo ?? ''))) {
    console.error(
      '❌ Falta --repo (o GITHUB_REPOSITORY) con formato owner/repo.'
    );
    return 2;
  }
  if (!token) {
    console.error(
      '❌ Falta un token admin-capable: --token, IMMUTABLE_RELEASES_TOKEN o GITHUB_TOKEN.'
    );
    return 2;
  }

  try {
    if (args.enable) {
      const { status } = await requestImmutableReleases({
        repo,
        token,
        method: 'PUT',
      });

      if (status === 200 || status === 204) {
        console.log('Immutable Releases habilitado.');
        return 0;
      }
      // 409: ya habilitado (por ejemplo, forzado a nivel de organización).
      if (status === 409) {
        console.log(
          'Immutable Releases ya estaba habilitado (HTTP 409; posible enforcement de la organización).'
        );
        return 0;
      }

      console.error(
        `::error title=immutable-releases::No se pudo habilitar Immutable Releases (HTTP ${status}).`
      );
      return 1;
    }

    const { status } = await requestImmutableReleases({ repo, token });
    const verdict = evaluateImmutableReleases({
      status,
      failOnDisabled: Boolean(args['fail-on-disabled']),
      failOnUnknown: Boolean(args['fail-on-unknown']),
    });

    printAnnotation(verdict.level, verdict.message);
    return verdict.exitCode;
  } catch (error) {
    console.error(
      `::error title=immutable-releases::Error consultando Immutable Releases: ${error.message}`
    );
    return 1;
  }
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  process.exitCode = await main();
}
