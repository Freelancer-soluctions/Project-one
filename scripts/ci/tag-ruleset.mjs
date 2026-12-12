#!/usr/bin/env node

// ============================================================================
// tag-ruleset.mjs — payload del ruleset de inmutabilidad de tags
// (change `ci-stage5-tag-immutability`)
// ============================================================================
// GHCR NO tiene inmutabilidad de tags nativa. La prevención se hace en git con
// un ruleset `target: tag` que restringe creaciones/actualizaciones/borrados de
// `refs/tags/v*.*.*`, con bypass SOLO para el release actor (la GitHub App que
// crea el tag en `version`, Stage 5).
//
// Este script construye el payload (no lo aplica) para que el cambio viva en el
// repo, versionado y testeado. Aplicarlo es una mutación de gobernanza que
// requiere el integration id de la App:
//
//   node scripts/ci/tag-ruleset.mjs --app-integration-id <ID> --out tag-ruleset.json
//   gh api -X POST repos/<owner>/<repo>/rulesets --input tag-ruleset.json
//
// Para actualizar un ruleset existente: `GET /rulesets`, `${id}` y `PUT`.
// Si el App no tiene bypass, el `version` de Stage 5 fallará al crear el tag:
// ese es el comportamiento correcto (fail-closed), no un motivo para abrir el
// bypass a `RepositoryRole`.
// ============================================================================

import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Patrón de tags de release protegidos. `*` no cruza `/`. */
export const PROTECTED_TAG_PATTERN = 'refs/tags/v*.*.*';

/**
 * Construye el payload del ruleset de tags.
 *
 * @param {object} input
 * @param {string|number|undefined} input.appIntegrationId integration id de la GitHub App release
 * @param {string} [input.name]
 * @returns {{ payload: object | null, errors: string[] }}
 */
export function buildTagRuleset({ appIntegrationId, name } = {}) {
  const errors = [];
  const actorId = Number(appIntegrationId);

  if (
    appIntegrationId === undefined ||
    appIntegrationId === null ||
    appIntegrationId === ''
  ) {
    errors.push(
      'appIntegrationId es obligatorio: sin bypass para la App release, semantic-release no puede crear el tag'
    );
  } else if (!Number.isInteger(actorId) || actorId <= 0) {
    errors.push(`appIntegrationId inválido: "${appIntegrationId}"`);
  }

  if (errors.length > 0) return { payload: null, errors };

  return {
    payload: {
      name: name ?? 'Tag Immutability (v*.*.*)',
      target: 'tag',
      enforcement: 'active',
      conditions: {
        ref_name: { include: [PROTECTED_TAG_PATTERN], exclude: [] },
      },
      // Restrict creations + updates + deletions: el tag de release no puede
      // crearse fuera del release actor ni mutarse/borrarse después.
      rules: [{ type: 'creation' }, { type: 'update' }, { type: 'deletion' }],
      bypass_actors: [
        {
          actor_id: actorId,
          actor_type: 'Integration',
          bypass_mode: 'always',
        },
      ],
    },
    errors: [],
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

  if (!args['app-integration-id']) {
    console.error(
      'Usage: node scripts/ci/tag-ruleset.mjs --app-integration-id <ID> [--name <name>] [--out <file>]'
    );
    process.exit(1);
  }

  const { payload, errors } = buildTagRuleset({
    appIntegrationId: args['app-integration-id'],
    name: typeof args.name === 'string' ? args.name : undefined,
  });

  if (errors.length > 0) {
    console.error('❌ Payload del ruleset inválido:');
    for (const error of errors) console.error(`  - ${error}`);
    process.exit(1);
  }

  const json = `${JSON.stringify(payload, null, 2)}\n`;
  if (typeof args.out === 'string') {
    writeFileSync(args.out, json, 'utf8');
    console.log(`✅ Ruleset escrito en ${args.out}`);
    return;
  }
  process.stdout.write(json);
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  main();
}
