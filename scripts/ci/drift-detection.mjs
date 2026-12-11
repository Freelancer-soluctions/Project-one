#!/usr/bin/env node

// ============================================================================
// drift-detection.mjs — detección de mutación de tags de release
// (change `ci-stage5-tag-immutability`)
// ============================================================================
// GHCR no ofrece inmutabilidad de tags, así que después de la prevención (el
// ruleset de tags, `scripts/ci/tag-ruleset.mjs`) y de la verificación post-push
// (`publish` + `digest-gate`, §29.11) queda la DETECCIÓN programada.
//
// El "ledger" no es un fichero: es el propio grafo de git.
// `phase: version` (Stage 5) crea el tag de git `vX.Y.Z` (protegido por el
// ruleset) y el tag de imagen `sha-<short>` (inmutable por convención, atado al
// commit). Desde ahí se puede reconstruir el digest esperado de cada release
// sin guardar estado:
//
//   commit      = commit del tag git `vX.Y.Z`
//   commitTag   = sha-<7 primeros caracteres del commit>
//   esperado    = digest actual de `<image>:sha-<short>` (la referencia inmutable)
//   observado   = digest actual de `<image>:vX.Y.Z`
//
// Si difieren, el tag de versión fue mutado (re-push, error humano o actor con
// permisos). También se revisa el alias `X.Y` contra el último patch estable de
// esa minor, que es el que `version` promovió.
//
// Solo DETECTA: emite `::warning::` y sale 0 (por diseño, no bloquea nada). Con
// `--fail-on-drift` sale 1 para poder promoverlo a gate en el futuro.
//
// Uso:
//   node scripts/ci/drift-detection.mjs --image ghcr.io/owner/repo
//   node scripts/ci/drift-detection.mjs --image ... --releases-json rel.json --digests-json digests.json
// ============================================================================

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const TAG_PATTERN =
  /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?$/;

/**
 * Parsea un tag de release `vX.Y.Z` (pre-release opcional).
 * @param {string} name
 * @returns {{ tag: string, version: string, major: number, minor: number, patch: number, prerelease: string | null } | null}
 */
export function parseTag(name) {
  const match = TAG_PATTERN.exec(String(name ?? '').trim());
  if (!match) return null;
  const [, major, minor, patch, prerelease] = match;
  return {
    tag: `v${major}.${minor}.${patch}${prerelease ? `-${prerelease}` : ''}`,
    version: `${major}.${minor}.${patch}${prerelease ? `-${prerelease}` : ''}`,
    major: Number(major),
    minor: Number(minor),
    patch: Number(patch),
    prerelease: prerelease ?? null,
  };
}

/**
 * Tag de imagen inmutable derivado del commit (`sha-<7>`), el mismo que publica
 * Stage 5 (`publish`).
 * @param {string} commit
 * @returns {string}
 */
export function commitImageTag(commit) {
  return `sha-${String(commit ?? '').slice(0, 7)}`;
}

/**
 * Evalúa el drift a partir de datos ya resueltos (función pura).
 *
 * @param {object} input
 * @param {Array<{tag: string, version: string, major: number, minor: number, patch: number, prerelease: string | null, commit: string, commitTag: string, digest: string | null, commitDigest: string | null}>} input.releases
 * @param {Array<{alias: string, digest: string | null, expectedDigest: string | null}>} [input.minorAliases]
 * @returns {{ findings: Array<{type: string, tag: string, message: string}>, ok: boolean }}
 */
export function evaluateDrift({ releases = [], minorAliases = [] } = {}) {
  const findings = [];

  for (const release of releases) {
    if (!release.digest) {
      findings.push({
        type: 'missing-version-tag',
        tag: release.tag,
        message: `el tag ${release.tag} no existe en el registry (¿release a medias o borrado?)`,
      });
      continue;
    }
    if (!release.commitDigest) {
      findings.push({
        type: 'missing-commit-tag',
        tag: release.tag,
        message: `no se pudo resolver ${release.commitTag} (imagen inmutable del commit): no se puede verificar ${release.tag}`,
      });
      continue;
    }
    if (release.digest !== release.commitDigest) {
      findings.push({
        type: 'digest-drift',
        tag: release.tag,
        message:
          `${release.tag} apunta a ${release.digest}, pero ${release.commitTag} ` +
          `(mismo commit ${release.commit}) apunta a ${release.commitDigest}: TAG MUTADO`,
      });
    }
  }

  for (const alias of minorAliases) {
    if (!alias.expectedDigest) continue; // no hay release estable para esa minor
    if (!alias.digest) {
      findings.push({
        type: 'missing-minor-alias',
        tag: alias.alias,
        message: `el alias ${alias.alias} no existe en el registry (esperado: ${alias.expectedDigest})`,
      });
      continue;
    }
    if (alias.digest !== alias.expectedDigest) {
      findings.push({
        type: 'minor-alias-drift',
        tag: alias.alias,
        message:
          `el alias ${alias.alias} apunta a ${alias.digest}, ` +
          `pero el último patch estable apunta a ${alias.expectedDigest}: ALIAS DESACTUALIZADO o MUTADO`,
      });
    }
  }

  return { findings, ok: findings.length === 0 };
}

/**
 * Agrupa los releases estables por `X.Y` y devuelve el último patch de cada
 * minor (el que el alias `X.Y` debe apuntar).
 * @param {Array<{major: number, minor: number, patch: number, digest: string | null, prerelease: string | null}>} releases
 * @returns {Array<{alias: string, expectedDigest: string}>}
 */
export function latestPatchPerMinor(releases) {
  const byMinor = new Map();
  for (const release of releases) {
    if (release.prerelease) continue;
    const alias = `${release.major}.${release.minor}`;
    const current = byMinor.get(alias);
    if (!current || release.patch > current.patch) byMinor.set(alias, release);
  }
  return [...byMinor.entries()]
    .filter(([, release]) => Boolean(release.digest))
    .map(([alias, release]) => ({ alias, expectedDigest: release.digest }))
    .sort((a, b) => a.alias.localeCompare(b.alias, 'en', { numeric: true }));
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

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

/** Tags de release del repo con el commit al que apuntan. */
function listGitReleases() {
  const names = git(['for-each-ref', '--format=%(refname:short)', 'refs/tags'])
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  return names
    .filter((name) => parseTag(name))
    .map((tag) => ({ tag, commit: git(['rev-parse', `${tag}^{commit}`]) }))
    .sort((a, b) => a.tag.localeCompare(b.tag, 'en', { numeric: true }));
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

/** Digest actual de `<image>:<tag>` (null si el tag no existe). */
function inspectDigest(image, tag) {
  try {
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
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    );
    const manifest = JSON.parse(raw);
    return typeof manifest.digest === 'string' ? manifest.digest : null;
  } catch {
    return null;
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const image = args.image;
  const failOnDrift = args['fail-on-drift'] === true;

  if (!image) {
    console.error(
      'Usage: node scripts/ci/drift-detection.mjs --image <repo> [--releases-json <file>] [--digests-json <file>] [--fail-on-drift]'
    );
    process.exit(1);
  }

  const releases = args['releases-json']
    ? readJson(args['releases-json'], 'los releases')
    : listGitReleases();
  const injectedDigests = args['digests-json']
    ? readJson(args['digests-json'], 'los digests')
    : null;

  const digestCache = new Map();
  const resolveDigest = (tag) => {
    if (injectedDigests) {
      return Object.prototype.hasOwnProperty.call(injectedDigests, tag)
        ? (injectedDigests[tag] ?? null)
        : null;
    }
    if (!digestCache.has(tag)) digestCache.set(tag, inspectDigest(image, tag));
    return digestCache.get(tag);
  };

  const resolved = [];
  for (const { tag, commit } of releases) {
    const parsed = parseTag(tag);
    if (!parsed) continue;
    const commitTag = commitImageTag(commit);
    resolved.push({
      ...parsed,
      commit,
      commitTag,
      digest: resolveDigest(tag),
      commitDigest: resolveDigest(commitTag),
    });
  }

  const minorAliases = latestPatchPerMinor(resolved).map(
    ({ alias, expectedDigest }) => ({
      alias,
      expectedDigest,
      digest: resolveDigest(alias),
    })
  );

  const { findings, ok } = evaluateDrift({
    releases: resolved,
    minorAliases,
  });

  console.log(
    `Releases analizados: ${resolved.length} · alias de minor: ${minorAliases.length} · imagen: ${image}`
  );

  if (ok) {
    console.log(
      '✅ Sin drift: cada tag de versión apunta al digest de su commit'
    );
    return;
  }

  for (const finding of findings) {
    const message = finding.message.replace(/\s*\n\s*/g, ' ');
    console.log(`::warning::[tag-immutability] ${message}`);
  }
  console.error(
    `⚠️ ${findings.length} hallazgo(s) de drift. GHCR no hace inmutable un tag: ` +
      'investiga el re-push y compara con `sha-<short>` del mismo commit.'
  );

  if (failOnDrift) process.exit(1);
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  main();
}
