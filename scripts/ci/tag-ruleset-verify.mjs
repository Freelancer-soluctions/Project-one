#!/usr/bin/env node

// ============================================================================
// tag-ruleset-verify.mjs — guard de config-drift del ruleset de tags
// (change `ci-ruleset-config-drift-guard`)
// ============================================================================
// El ruleset `target: tag` (`scripts/ci/tag-ruleset.mjs`) es la única defensa
// de PREVENCIÓN contra mutación de tags: GHCR no tiene inmutabilidad nativa.
// Pero nadie vigila el ruleset mismo: un admin puede desactivar `enforcement`,
// ampliar el bypass o borrar el ruleset sin dejar rastro (en plan Free no hay
// audit log streaming). Este script aserta que el ruleset live es equivalente
// al payload que genera `buildTagRuleset()` (fuente de verdad versionada).
//
// Dos llamadas (la LIST omite conditions/rules/bypass_actors):
//   1. GET /repos/{owner}/{repo}/rulesets?targets=tag  → existencia por nombre
//   2. GET /repos/{owner}/{repo}/rulesets/{id}         → comparación completa
//
// IMPORTANTE: `bypass_actors` solo se devuelve a quien puede escribir el
// ruleset. `GITHUB_TOKEN` NO puede recibir el scope `administration` (no es una
// clave válida de `permissions:` en Actions), así que el workflow usa un token
// admin-capable (`RULESET_ADMIN_TOKEN`, o `IMMUTABLE_RELEASES_TOKEN` que ya
// existe con Administration: read). Si el campo se omite, el estado del bypass
// es "unknown" (warning), NO "vacío" (drift).
//
// Solo detecta: por defecto exit 0 (warning + issue en el workflow), igual que
// el drift de digests. `--fail-on-drift` / `--fail-on-absent` /
// `--fail-on-unknown` lo promueven a gate si se quiere máxima seguridad.
//
// Uso:
//   node scripts/ci/tag-ruleset-verify.mjs --check \
//     --app-integration-id <APP_ID> [--repo <owner/repo>] [--token <token>]
//
// Salida: anotaciones `::warning::`/`::error::` de Actions, `verdict` y
// `summary` en `$GITHUB_OUTPUT` (los consume el step de gestión del issue).
// ============================================================================

import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { buildTagRuleset } from './tag-ruleset.mjs';

const API_BASE = 'https://api.github.com';
const REPO_PATTERN = /^[^/\s]+\/[^/\s]+$/;

export const EXPECTED_RULESET_NAME = 'Tag Immutability (v*.*.*)';
const EXPECTED_RULE_TYPES = ['creation', 'update', 'deletion'];
const ALLOWED_FLAGS = new Set([
  'check',
  'repo',
  'token',
  'app-integration-id',
  'name',
  'fail-on-drift',
  'fail-on-absent',
  'fail-on-unknown',
  'help',
  'h',
]);

/** Compara dos listas de strings como conjuntos (orden-insensible). */
function sameSet(left, right) {
  const a = [...new Set(left)].sort();
  const b = [...new Set(right)].sort();
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/**
 * Busca el ruleset esperado por nombre en la respuesta de LIST (`id` y `name`
 * sí vienen en la lista; conditions/rules/bypass_actors, no).
 *
 * @param {Array<object>} rulesets
 * @param {string} [name]
 * @returns {object | null}
 */
export function findRuleset(rulesets, name = EXPECTED_RULESET_NAME) {
  return (rulesets ?? []).find((ruleset) => ruleset?.name === name) ?? null;
}

/**
 * Compara el ruleset live (respuesta by-id) contra `buildTagRuleset()`.
 *
 * @param {object} input
 * @param {object | null} input.live detalle devuelto por GET /rulesets/{id}
 * @param {string|number} input.appIntegrationId
 * @param {string} [input.name]
 * @returns {{verdict: 'ok' | 'drift' | 'unknown' | 'absent', findings: string[]}}
 */
export function evaluateTagRuleset({
  live,
  appIntegrationId,
  name = EXPECTED_RULESET_NAME,
} = {}) {
  if (!live) {
    return {
      verdict: 'absent',
      findings: [
        `No existe el ruleset "${name}" (target: tag). Aplícalo con ` +
          '`scripts/ci/tag-ruleset.mjs` (docs/CONTEXT-CICD.md §29.13).',
      ],
    };
  }

  const { payload: expected, errors } = buildTagRuleset({
    appIntegrationId,
    name,
  });
  if (errors.length > 0) {
    throw new Error(`payload esperado inválido: ${errors.join('; ')}`);
  }

  const findings = [];

  if (live.name !== expected.name) {
    findings.push(`name: esperado "${expected.name}", live "${live.name}"`);
  }
  if (live.target !== expected.target) {
    findings.push(
      `target: esperado "${expected.target}", live "${live.target}"`
    );
  }
  if (live.enforcement !== expected.enforcement) {
    findings.push(
      `enforcement: esperado "${expected.enforcement}", live "${live.enforcement}"`
    );
  }

  const liveInclude = live.conditions?.ref_name?.include ?? [];
  const liveExclude = live.conditions?.ref_name?.exclude ?? [];
  if (!sameSet(liveInclude, expected.conditions.ref_name.include)) {
    findings.push(
      `conditions.ref_name.include: esperado ${JSON.stringify(
        expected.conditions.ref_name.include
      )}, live ${JSON.stringify(liveInclude)}`
    );
  }
  if (!sameSet(liveExclude, expected.conditions.ref_name.exclude)) {
    findings.push(
      `conditions.ref_name.exclude: esperado ${JSON.stringify(
        expected.conditions.ref_name.exclude
      )}, live ${JSON.stringify(liveExclude)}`
    );
  }

  const liveRuleTypes = Array.isArray(live.rules)
    ? live.rules.map((rule) => rule?.type).filter(Boolean)
    : [];
  const missingRules = EXPECTED_RULE_TYPES.filter(
    (type) => !liveRuleTypes.includes(type)
  );
  const extraRules = liveRuleTypes.filter(
    (type) => !EXPECTED_RULE_TYPES.includes(type)
  );
  if (missingRules.length > 0) {
    findings.push(`rules: faltan ${missingRules.join(', ')}`);
  }
  if (extraRules.length > 0) {
    findings.push(`rules: sobran ${extraRules.join(', ')}`);
  }

  // `bypass_actors` se omite si el token no puede escribir el ruleset. No es
  // lo mismo que una lista vacía: vacío = drift, ausente = "unknown".
  const bypassUnknown = !Object.prototype.hasOwnProperty.call(
    live,
    'bypass_actors'
  );
  if (!bypassUnknown) {
    const actors = Array.isArray(live.bypass_actors) ? live.bypass_actors : [];
    const expectedActor = expected.bypass_actors[0];

    if (actors.length !== 1) {
      findings.push(
        `bypass_actors: esperado exactamente 1 actor, live ${actors.length}`
      );
    }

    const forbidden = actors.filter(
      (actor) =>
        actor?.actor_type === 'RepositoryRole' ||
        actor?.actor_type === 'OrganizationAdmin'
    );
    if (forbidden.length > 0) {
      findings.push(
        `bypass_actors: contiene actores prohibidos ${forbidden
          .map((actor) => actor.actor_type)
          .join(', ')}`
      );
    }

    const integrations = actors.filter(
      (actor) => actor?.actor_type === 'Integration'
    );
    const matchesApp = integrations.filter(
      (actor) => Number(actor?.actor_id) === Number(expectedActor.actor_id)
    );
    if (integrations.length !== 1 || matchesApp.length !== 1) {
      findings.push(
        `bypass_actors: esperado 1 Integration con actor_id ${expectedActor.actor_id}, ` +
          `live ${JSON.stringify(
            actors.map((actor) => ({
              actor_id: actor?.actor_id,
              actor_type: actor?.actor_type,
            }))
          )}`
      );
    }

    // `bypass_mode` es parte del payload esperado (`always`): cambiarlo altera
    // cuándo aplica el bypass (p. ej. `pull_request` dejaría de cubrir el push
    // del tag) y rompería el release o la protección.
    const wrongMode = actors.filter(
      (actor) => actor?.bypass_mode !== expectedActor.bypass_mode
    );
    if (wrongMode.length > 0) {
      findings.push(
        `bypass_actors: bypass_mode esperado "${expectedActor.bypass_mode}", ` +
          `live ${JSON.stringify(wrongMode.map((actor) => actor?.bypass_mode))}`
      );
    }
  }

  if (findings.length > 0) return { verdict: 'drift', findings };
  if (bypassUnknown) {
    return {
      verdict: 'unknown',
      findings: [
        'bypass_actors no se devolvió en la respuesta (el token no puede escribir el ruleset). ' +
          'Configura RULESET_ADMIN_TOKEN (Administration: read) para verificar el bypass.',
      ],
    };
  }
  return { verdict: 'ok', findings: [] };
}

async function githubGet({ path, token, fetchImpl = globalThis.fetch }) {
  const response = await fetchImpl(`${API_BASE}${path}`, {
    method: 'GET',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'project-one-ci-tag-ruleset-verify',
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

/**
 * GET /repos/{owner}/{repo}/rulesets?targets=tag
 *
 * @returns {Promise<{status: number, body: unknown}>}
 */
/** Valida repo y token antes de tocar la API. */
function assertRepoAndToken(repo, token) {
  if (!REPO_PATTERN.test(String(repo ?? ''))) {
    throw new Error(`repo inválido: "${repo}" (formato owner/repo)`);
  }
  if (!token) throw new Error('falta el token');
}

export async function fetchTagRulesets({ repo, token, fetchImpl } = {}) {
  assertRepoAndToken(repo, token);

  const [owner, name] = repo.split('/');
  return githubGet({
    path: `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
      name
    )}/rulesets?targets=tag`,
    token,
    fetchImpl,
  });
}

/**
 * GET /repos/{owner}/{repo}/rulesets/{id}
 *
 * @returns {Promise<{status: number, body: unknown}>}
 */
export async function fetchTagRulesetById({ repo, id, token, fetchImpl } = {}) {
  assertRepoAndToken(repo, token);
  if (!id) throw new Error('falta el id del ruleset');

  const [owner, name] = repo.split('/');
  return githubGet({
    path: `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
      name
    )}/rulesets/${encodeURIComponent(id)}`,
    token,
    fetchImpl,
  });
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

function writeOutputs(verdict, summary, file = process.env.GITHUB_OUTPUT) {
  if (!file) return;
  const escaped = String(summary).replace(/\r?\n/g, ' ');
  appendFileSync(file, `verdict=${verdict}\nsummary=${escaped}\n`, 'utf8');
}

function printVerdict(verdict, findings) {
  if (verdict === 'ok') {
    console.log('✅ Tag ruleset live ≡ buildTagRuleset().');
    return;
  }
  const title = {
    drift: 'tag-ruleset-drift',
    absent: 'tag-ruleset-absent',
    unknown: 'tag-ruleset-unknown',
    error: 'tag-ruleset-error',
  }[verdict];
  for (const finding of findings) {
    console.log(`::warning title=${title}::${finding}`);
  }
}

export async function main(
  argv = process.argv.slice(2),
  env = process.env,
  fetchImpl = globalThis.fetch
) {
  const args = parseArgs(argv);

  if (args.help || args.h) {
    console.log(
      'Usage: node scripts/ci/tag-ruleset-verify.mjs --check ' +
        '--app-integration-id <APP_ID> [--repo <owner/repo>] [--token <token>] ' +
        '[--fail-on-drift] [--fail-on-absent] [--fail-on-unknown]'
    );
    return 0;
  }

  // `--check` es la única acción: se acepta por simetría con
  // `immutable-releases.mjs`, pero cualquier otro flag es un error de uso en
  // vez de un no-op silencioso (un `--enable` mal tecleado no debe pasar verde).
  const unknownFlags = Object.keys(args).filter(
    (key) => !ALLOWED_FLAGS.has(key)
  );
  if (unknownFlags.length > 0) {
    console.error(
      `❌ Flags desconocidos: ${unknownFlags.map((key) => `--${key}`).join(', ')}. ` +
        'Este script solo verifica (--check).'
    );
    return 2;
  }

  const repo = args.repo ?? env.GITHUB_REPOSITORY;
  const token =
    args.token ??
    env.RULESET_ADMIN_TOKEN ??
    env.IMMUTABLE_RELEASES_TOKEN ??
    env.GITHUB_TOKEN ??
    env.GH_TOKEN;
  const appIntegrationId =
    args['app-integration-id'] ?? env.APP_ID ?? env.APP_INTEGRATION_ID;
  const name =
    typeof args.name === 'string' ? args.name : EXPECTED_RULESET_NAME;

  if (!REPO_PATTERN.test(String(repo ?? ''))) {
    console.error(
      '❌ Falta --repo (o GITHUB_REPOSITORY) con formato owner/repo.'
    );
    return 2;
  }
  if (!token) {
    console.error(
      '❌ Falta un token admin-capable: --token, RULESET_ADMIN_TOKEN, IMMUTABLE_RELEASES_TOKEN o GITHUB_TOKEN.'
    );
    return 2;
  }
  if (
    appIntegrationId === undefined ||
    appIntegrationId === null ||
    appIntegrationId === ''
  ) {
    console.error(
      '❌ Falta --app-integration-id (o APP_ID): sin el actor_id de la App no se puede verificar el bypass.'
    );
    return 2;
  }

  const failFor = {
    drift: Boolean(args['fail-on-drift']),
    absent: Boolean(args['fail-on-absent']),
    unknown: Boolean(args['fail-on-unknown']),
  };

  const finish = (verdict, findings) => {
    printVerdict(verdict, findings);
    writeOutputs(
      verdict,
      findings.join(' | ') || 'sin hallazgos',
      env.GITHUB_OUTPUT
    );
    return failFor[verdict] ? 1 : 0;
  };

  // Error de infraestructura (HTTP inesperado, red): no es un veredicto de
  // drift, pero deja `verdict=error` para que el workflow abra/actualice el
  // issue aunque el step salga en rojo.
  const failWith = (message) => {
    console.error(`::error title=tag-ruleset-verify::${message}`);
    writeOutputs('error', message, env.GITHUB_OUTPUT);
    return 1;
  };

  try {
    const list = await fetchTagRulesets({ repo, token, fetchImpl });

    if (list.status === 401 || list.status === 403) {
      return finish('unknown', [
        `No se pudo listar los rulesets (HTTP ${list.status}). El token no tiene permiso de administración.`,
      ]);
    }
    if (list.status >= 500) {
      return finish('unknown', [
        `Error transitorio de la API de GitHub al listar rulesets (HTTP ${list.status}). Se reintentará en el próximo run.`,
      ]);
    }
    if (list.status !== 200) {
      return failWith(
        `Respuesta inesperada al listar rulesets: HTTP ${list.status}.`
      );
    }

    const match = findRuleset(list.body, name);
    if (!match) {
      return finish('absent', [
        `No existe el ruleset "${name}" (target: tag). Aplícalo con ` +
          '`scripts/ci/tag-ruleset.mjs` (docs/CONTEXT-CICD.md §29.13).',
      ]);
    }

    const detail = await fetchTagRulesetById({
      repo,
      id: match.id,
      token,
      fetchImpl,
    });

    if (detail.status === 401 || detail.status === 403) {
      return finish('unknown', [
        `No se pudo leer el ruleset ${match.id} (HTTP ${detail.status}). El token no tiene permiso de administración.`,
      ]);
    }
    if (detail.status === 404) {
      return finish('absent', [
        `El ruleset ${match.id} desapareció entre la LIST y el GET by-id (HTTP 404).`,
      ]);
    }
    if (detail.status >= 500) {
      return finish('unknown', [
        `Error transitorio de la API de GitHub al leer el ruleset ${match.id} (HTTP ${detail.status}). Se reintentará en el próximo run.`,
      ]);
    }
    if (detail.status !== 200) {
      return failWith(
        `Respuesta inesperada del ruleset ${match.id}: HTTP ${detail.status}.`
      );
    }

    const { verdict, findings } = evaluateTagRuleset({
      live: detail.body,
      appIntegrationId,
      name,
    });
    return finish(verdict, findings);
  } catch (error) {
    return failWith(`Error verificando el ruleset: ${error.message}`);
  }
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  process.exitCode = await main();
}
