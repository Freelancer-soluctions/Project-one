#!/usr/bin/env node

// ============================================================================
// stage-aggregator-verdict.mjs — veredicto estricto de los agregadores de
// stage/raíz (change `ci-gaps-priority-1-2`, G2+G3; `build-quality-complete`
// añadido por `ci-artifact-content-validation`)
// ============================================================================
// `postbuild-tests-complete`, `postbuild-analysis-complete`, `ci-complete`,
// `build-security-complete` y `build-quality-complete` comparten el mismo
// contrato que `build-complete`:
// cualquier resultado distinto de `success` falla (`failure`, `cancelled` o
// `skipped`), salvo los skips legítimos de cada stage:
//   - postbuild-tests: `test-integration`/`test-smoke`/`image-boot-smoke` son
//     path-scoped a `server`/`shared` (autorizados solo si el área no cambió,
//     fail-closed si falta el output de `repo-discovery`) y `e2e` vive en
//     `if: false` por diseño incremental;
//   - postbuild-analysis: los 4 jobs de análisis viven en `if: false`
//     (SonarQube sin credenciales, DepCheck incremental);
//   - ci-complete: TODOS sus `needs` corren cuando él corre, así que ningún
//     skip es autorizado;
//   - build-security: `trivy` vive en `if: github.event_name != 'pull_request'`
//     (skip autorizado solo en PRs) y `attest` en `if: github.event_name ==
//     'push'` (skip autorizado en PRs y merge queue: la atestación vincula el
//     commit que aterrizó en main, no el efímero de la merge queue). Necesita
//     `EVENT_NAME`; fail-closed si el evento falta;
//   - build-quality: ningún skip es autorizado (`artifact-content-validation` e
//     `image-layer-efficiency` nunca se skipean si `image` tuvo éxito; un skip
//     significa que `image` falló o se canceló, y eso debe teñir el agregador).
//
// Vive fuera del YAML para poder testear el veredicto sin ejecutar Actions
// (`scripts/ci/stage-aggregator-verdict.test.mjs`, `npm run test:scripts`).
//
// Uso: node scripts/ci/stage-aggregator-verdict.mjs <mode>
//   mode ∈ postbuild-tests | postbuild-analysis | ci-complete | build-security |
//          build-quality | build-substage | build-complete
// Entrada (env): NEEDS (JSON de `toJSON(needs)`), EVENT_NAME (`github.event_name`,
// solo lo usa build-security para autorizar el skip de `trivy` en PRs).
// Salida: una línea `<job>: <result>` por entrada problemática; exit 1 si hay
// alguna, 0 si todo es success o un skipped autorizado.
// ============================================================================

import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Jobs `if: false` con skip permanente autorizado, por modo. */
const DISABLED_JOBS = {
  'postbuild-tests': new Set(['e2e']),
  'postbuild-analysis': new Set([
    'client-sonarqube',
    'server-sonarqube',
    'client-depcheck',
    'server-depcheck',
  ]),
  'ci-complete': new Set(),
  'build-security': new Set(),
  'build-quality': new Set(),
  'build-substage': new Set(),
  'build-complete': new Set(),
};

/**
 * Skips que solo están autorizados para una lista de `github.event_name`.
 * `build-security`:
 *   - `trivy` (`if: github.event_name != 'pull_request'`): en PRs no hay imagen
 *     publicada que escanear; su skip es el comportamiento esperado.
 *   - `attest` (`if: github.event_name == 'push'`): la atestación vincula el
 *     commit que aterrizó en main, así que no corre ni en PRs ni en merge queue.
 * En cualquier otro evento, un skip de esos jobs es un fallo.
 */
const EVENT_SCOPED_SKIPS = {
  'build-security': new Map([
    ['trivy', ['pull_request']],
    ['attest', ['pull_request', 'merge_group']],
  ]),
  'build-substage': new Map([['validate', ['pull_request']]]),
};

/** Jobs de build con path-scoping server|shared|client (solo build-complete). */
const SCOPED_BUILD_JOBS = new Set(['build']);

/** Jobs de testing con path-scoping server|shared (solo postbuild-tests). */
const SCOPED_TESTING_JOBS = new Set([
  'test-integration',
  'test-smoke',
  'image-boot-smoke',
  'build', // también path-scoped en postbuild-tests (transitivo)
]);

const MODE_LABELS = {
  'postbuild-tests': 'POSTBUILD TESTS',
  'postbuild-analysis': 'POSTBUILD ANALYSIS',
  'ci-complete': 'CI COMPLETE',
  'build-security': 'BUILD SECURITY',
  'build-quality': 'BUILD QUALITY',
  'build-substage': 'BUILD SUBSTAGE',
  'build-complete': 'BUILD COMPLETE',
};

/**
 * `true` si el área se considera en ámbito. Fail-closed: un output ausente
 * cuenta como en-ámbito, igual que en `build-complete`.
 *
 * @param {string|undefined|null} value
 * @returns {boolean}
 */
function inScope(value) {
  if (value === undefined || value === null) return true;
  return value === 'true';
}

/**
 * ¿El `skipped` de este job está autorizado en este modo?
 *
 * @param {string} mode
 * @param {string} job
 * @param {{server?: string, shared?: string}} [areas]
 * @param {string} [event] `github.event_name`
 * @returns {boolean}
 */
function isSkipAuthorized(mode, job, areas = {}, event = '') {
  const disabled = DISABLED_JOBS[mode];
  if (disabled?.has(job)) return true;
  if (mode === 'postbuild-tests' && SCOPED_TESTING_JOBS.has(job)) {
    return !(inScope(areas.server) || inScope(areas.shared));
  }
  if (mode === 'build-complete' && SCOPED_BUILD_JOBS.has(job)) {
    return !(
      inScope(areas.server) ||
      inScope(areas.shared) ||
      inScope(areas.client)
    );
  }
  const eventScoped = EVENT_SCOPED_SKIPS[mode];
  if (eventScoped?.has(job))
    return event !== '' && eventScoped.get(job).includes(event);
  return false;
}

/**
 * Evalúa el veredicto de un agregador de stage.
 *
 * @param {object} input
 * @param {'postbuild-tests'|'postbuild-analysis'|'ci-complete'|'build-security'|'build-quality'|'build-substage'|'build-complete'} input.mode
 * @param {Record<string, {result?: string}>} input.needs
 * @param {string} [input.event] `github.event_name` (solo build-security)
 * @returns {string[]} entradas problemáticas (`<job>: <result>`)
 */
export function evaluateStageAggregator({ mode, needs, event = '' }) {
  const areas = needs?.['repo-discovery']?.outputs ?? {};

  return Object.entries(needs ?? {}).flatMap(([job, value]) => {
    const result = value?.result;
    if (result === 'success') return [];
    if (result === 'skipped' && isSkipAuthorized(mode, job, areas, event))
      return [];
    return [`${job}: ${result ?? 'missing'}`];
  });
}

function main() {
  const mode = process.argv[2];
  if (!mode || !(mode in MODE_LABELS)) {
    console.error(
      `✖ Modo inválido: ${mode ?? '(vacío)'}. Esperado: ${Object.keys(MODE_LABELS).join(' | ')}`
    );
    process.exit(1);
  }

  const rawNeeds = process.env.NEEDS ?? '{}';
  let needs;
  try {
    needs = JSON.parse(rawNeeds);
  } catch (error) {
    console.error(`✖ NEEDS no es JSON válido: ${error.message}`);
    process.exit(1);
  }

  const problematic = evaluateStageAggregator({
    mode,
    needs,
    event: process.env.EVENT_NAME ?? '',
  });

  if (problematic.length > 0) {
    console.error(
      `❌ Entrada no-success en el stage ${MODE_LABELS[mode]} (failure, cancelled o skip no autorizado):`
    );
    for (const line of problematic) console.error(`   ${line}`);
    console.error(
      '   Un skip solo se tolera si el job está desactivado por diseño, si (postbuild-tests) el área no cambió, ' +
        'o si (build-security) el evento es pull_request.'
    );
    process.exit(1);
  }

  console.log(
    `✅ ${MODE_LABELS[mode]} succeeded: todos los jobs terminaron en success o con skip autorizado`
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
