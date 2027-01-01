#!/usr/bin/env node

// ============================================================================
// stage-aggregator-verdict.mjs — veredicto estricto de los agregadores de
// stage/raíz (change `ci-gaps-priority-1-2`, G2+G3; `build-quality-complete`
// añadido por `ci-artifact-content-validation`)
// ============================================================================
// `postbuild-tests-complete`, `postbuild-security-complete`, `postbuild-analysis-complete`, `ci-complete`,
// `build-security-complete` y `build-quality-complete` comparten el mismo
// contrato que `build-complete`:
// cualquier resultado distinto de `success` falla (`failure`, `cancelled` o
// `skipped`), salvo los skips legítimos de cada stage:
//   - postbuild-tests: `test-integration`/`test-smoke`/`image-boot-smoke`/
//     `contract-pact` son path-scoped a `server`/`shared` y
//     `a11y-gate`/`visual-regression`/`e2e-critical`/`contract-pact-consumer` a `client`/`shared`
//     (autorizados solo si el área no cambió, fail-closed si falta el output
//     de `repo-discovery`); `e2e` vive en `if: false` por diseño incremental;
//   - postbuild-security: los 5 gates de seguridad son path-scoped a `server`/`shared`
//     (autorizados solo si el área no cambió);
//   - postbuild-analysis: `client-sonarqube`/`server-sonarqube` son
//     path-scoped a `client`/`server` y su skip se autoriza además cuando
//     `SONAR_ENABLED != 'true'` (flip apagado) o el PR viene de un fork;
//   - ci-complete: TODOS sus `needs` corren cuando él corre, así que ningún
//     skip es autorizado;
//   - build-security: `trivy` vive en `if: github.event_name != 'pull_request'`
//     (skip autorizado solo en PRs) y `attest` en `if: github.event_name ==
//     'push'` (skip autorizado en PRs y merge queue: la atestación vincula el
//     commit que aterrizó en main, no el efímero de la merge queue). Necesita
//     `EVENT_NAME`; fail-closed si el evento falta;
//   - build-quality: ningún skip es autorizado (`artifact-content-validation` e
//     `image-layer-efficiency` nunca se skipean si `image` tuvo éxito; un skip
//     significa que `image` falló o se canceló, y eso debe teñir el agregador);
//   - stage5-packaging / stage5-security / artifact: ningún skip es autorizado.
//     Los jobs de Stage 5 (`publish`, `digest-gate`, `publish-attest`,
//     `self-check`) y sus agregadores corren siempre que el workflow corre
//     (change `ci-stage5-publish-gate`); un skip solo puede venir de un fallo
//     de un `needs` previo, y eso debe teñir el agregador (fail-closed).
//   - stage7-testing / stage7-acceptance / stage7-quality / stage7-complete:
//     ningún skip es autorizado (changes `ci-stage7-e2e-regression` y
//     `ci-stage7-a11y-audit`).
//   - stage8-performance: skips autorizados solo para jobs condicionales:
//     `performance-autoscaling-validation` cuando `PROD_HPA_ENABLED != 'true'`
//     (N/A declarado: prod no tiene HPA; change `ci-stage8-autoscaling-validation`)
//     y `performance-lighthouse-budget` cuando `FRONTEND_ENABLED != 'true'`
//     (N/A declarado: sin frontend; change `ci-stage8-performance-budget-lighthouse`)
//     y `performance-rate-limit-load` cuando `RATE_LIMIT_LOAD_ACTIVE != 'true'`
//     (N/A declarado: staging sin rate-limit activo; change
//     `ci-stage8-security-rate-limit-load`).
//     Cualquier otro skip o un skip con la condición declarada activa tiñe el
//     agregador. `stage8-complete` no autoriza skips.
//   - stage9-testing / stage9-performance / stage9-governance / stage9-security /
//     stage9-complete: ningún skip es autorizado (change
//     `cd-stage9-aggregator-topology`). Stage 9 es el gate final antes del deploy
//     a producción; un skip tiñe el agregador.
//     (`governance-ci-budget-check`, `monitoring-synthetic-probe`,
//     `testing-test-data-fixture`, `testing-smoke-journeys`,
//     `testing-e2e-regression`, `governance-acceptance-record`,
//     `security-dast-active-scan`, `security-api-authz-ab`,
//     `security-api-rate-limit-burst`) y sus agregadores viven en `deploy.yml`.
//     Un skip (incluido el de un deploy sin AWS) tiñe el agregador.
//   - stage10-deploy-preconditions / stage10-deploy-iac / stage10-deploy-db /
//     stage10-deploy-strategy / stage10-deploy-analysis / stage10-deploy-cdn /
//     stage10-deploy-testing / stage10-deploy-governance: ningún skip es
//     autorizado (change `cd-stage10-deploy-aggregator-topology`). N/A via
//     exit 0 se cuenta como success; un skip (aunque sea de un deploy sin AWS)
//     tiñe el agregador. `STAGE10_TOPOLOGY` define el mapeo job->modo y
//     `validateStage10Topology` verifica mapeo, needs y ausencia de ciclos.
//
// Vive fuera del YAML para poder testear el veredicto sin ejecutar Actions
// (`scripts/ci/stage-aggregator-verdict.test.mjs`, `npm run test:scripts`).
//
// Uso: node scripts/ci/stage-aggregator-verdict.mjs <mode>
//   mode ∈ postbuild-tests | postbuild-security | postbuild-analysis | ci-complete | build-security |
//          build-quality | build-substage | build-complete |
//          stage5-packaging | stage5-security | artifact | stage6-testing | stage6-security | stage6-governance |
//          stage7-testing | stage7-acceptance | stage7-security | stage7-quality | stage7-complete |
//          stage8-performance | stage8-complete |
//          stage9-testing | stage9-performance | stage9-governance | stage9-security | stage9-complete |
//          stage10-deploy-preconditions | stage10-deploy-iac | stage10-deploy-db | stage10-deploy-strategy |
//          stage10-deploy-analysis | stage10-deploy-cdn | stage10-deploy-testing | stage10-deploy-governance
//
// `stage6-security` lo posee S1 (`cd-stage6-security-iac-plan-scan`): S2-S5
// solo añaden jobs a su `needs`. Ningún skip está autorizado.
// `stage6-governance` lo posee G1 (`cd-stage6-governance-attestation-verify`): G2-G3
// solo añaden jobs a su `needs`. Ningún skip está autorizado.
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
  'postbuild-security': new Set(),
  'postbuild-analysis': new Set(),
  'ci-complete': new Set(),
  'build-security': new Set(),
  'build-quality': new Set(),
  'build-substage': new Set(),
  'build-complete': new Set(),
  'stage5-packaging': new Set(),
  'stage5-security': new Set(),
  artifact: new Set(),
  'stage6-testing': new Set(),
  'stage6-security': new Set(),
  'stage6-governance': new Set(),
  'stage7-testing': new Set(),
  'stage7-acceptance': new Set(),
  'stage7-security': new Set(),
  'stage7-quality': new Set(),
  'stage7-complete': new Set(),
  'stage8-performance': new Set(),
  'stage8-complete': new Set(),
  'stage9-testing': new Set(),
  'stage9-performance': new Set(),
  'stage9-governance': new Set(),
  'stage9-security': new Set(),
  'stage9-complete': new Set(),
  'stage10-deploy-preconditions': new Set(),
  'stage10-deploy-iac': new Set(),
  'stage10-deploy-db': new Set(),
  'stage10-deploy-strategy': new Set(),
  'stage10-deploy-analysis': new Set(),
  'stage10-deploy-cdn': new Set(),
  'stage10-deploy-testing': new Set(),
  'stage10-deploy-governance': new Set(),
  'stage11-monitoring': new Set(),
  'stage11-complete': new Set(),
};

/**
 * Topologia Stage 10 DEPLOY: modo -> member jobs (change
 * `cd-stage10-deploy-aggregator-topology`, D1/D2). Cada job Stage 10 se mapea
 * a exactamente un modo. Los member jobs deben existir en el workflow (los
 * changes pendientes usan placeholders hasta aterrizar).
 */
export const STAGE10_TOPOLOGY = {
  'stage10-deploy-preconditions': ['cd-stage10-deploy-preconditions'],
  'stage10-deploy-iac': ['cd-stage10-iac-apply'],
  'stage10-deploy-db': ['cd-stage10-db-expand'],
  'stage10-deploy-strategy': [
    'cd-stage10-canary-strategy',
    'cd-stage10-traffic-router',
  ],
  'stage10-deploy-analysis': [
    'cd-stage10-canary-analysis-rollback',
    'cd-stage10-roll-forward-hotfix',
    'cd-stage10-roll-forward-policy-check',
  ],
  'stage10-deploy-cdn': ['cd-stage10-cdn-invalidation'],
  'stage10-deploy-testing': ['testing-production-smoke'],
  'stage10-deploy-governance': [
    'cd-stage10-deployment-event-record',
    'cd-stage10-immutable-release',
    'cd-stage10-dora-capture',
  ],
};

/**
 * Topologia Stage 11 (MONITORING): modo -> member jobs (change
 * `ci-stage11-aggregator-topology`, ADR-001/ADR-003). Cada job Stage 11 se
 * mapea a exactamente un modo. Los member jobs deben existir en el workflow
 * (los changes pendientes usan placeholders hasta aterrizar).
 *
 * - `stage11-monitoring`: sub-agregador que agrega los member jobs incluidos
 *   (observability, slo, cloudwatch, falco, rum, incident-response,
 *   auto-remediation). Los jobs POST-CD (uptime, business-kpi, dora-export,
 *   status-page, backup-restore, postmortem, data-breach, dead-man-switch,
 *   stale-branch-cleanup, registry-cleanup, evidence-retention, cache-hygiene,
 *   secret-rotation-audit, compute-validity, access-review, audit-trail-export,
 *   synthetic-monitoring, digest-rescan, dora-export, feature-flag-kill-switch,
 *   kill-switch-drill) corren en workflows separados y estan EXCLUIDOS.
 * - `stage11-complete`: raiz que agrega `stage11-monitoring`.
 */
export const STAGE11_TOPOLOGY = {
  'stage11-monitoring': [
    'cd-stage11-auto-remediation-ecs',
    'cd-stage11-incident-response-alerting',
    'cd-stage11-observability-stack',
    'cd-stage11-rum-core-web-vitals',
    'cd-stage11-runtime-security-falco',
    'cd-stage11-slo-error-budget',
  ],
  'stage11-complete': ['stage11-monitoring'],
};

/** Patron de ids de jobs Stage 11 (member jobs, no agregadores). */
const STAGE11_JOB_RE = /^cd-stage11-/;

/** Patron de ids de jobs Stage 10 (member jobs, no agregadores). */
const STAGE10_JOB_RE = /^(cd-stage10-|testing-production-smoke$)/;

function asArray(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

/**
 * Verifica la topologia Stage 10 sobre los jobs del workflow:
 * - todos los modos definidos en `STAGE10_TOPOLOGY` existen en el script;
 * - cada job Stage 10 del workflow esta mapeado a exactamente un modo;
 * - cada member job del mapeo existe en el workflow;
 * - cada agregador `stage10-deploy-*` declara `needs` igual a sus members;
 * - `deploy-production.needs` incluye los 8 agregadores y ningun member job;
 * - no hay ciclo hacia `deploy-production`.
 *
 * @param {{ jobs: Record<string, { needs?: string | string[] }> }} input
 * @returns {string[]} errores de topologia (vacio = OK)
 */
export function validateStage10Topology({ jobs = {} } = {}) {
  const errors = [];
  const jobsMap = jobs ?? {};
  const memberToMode = new Map();
  for (const [mode, members] of Object.entries(STAGE10_TOPOLOGY)) {
    if (!(mode in DISABLED_JOBS) || !(mode in MODE_LABELS)) {
      errors.push(`${mode}: modo no definido en el agregador`);
    }
    if (!Array.isArray(members) || members.length === 0) {
      errors.push(`${mode}: modo sin member jobs`);
    }
    for (const member of asArray(members)) {
      if (memberToMode.has(member)) {
        errors.push(
          `${member}: mapeado a mas de un modo (${memberToMode.get(member)}, ${mode})`
        );
      } else {
        memberToMode.set(member, mode);
      }
      if (!Object.prototype.hasOwnProperty.call(jobsMap, member)) {
        errors.push(
          `${mode}: member job inexistente en el workflow: ${member}`
        );
      }
    }
  }
  for (const jobId of Object.keys(jobsMap)) {
    if (!STAGE10_JOB_RE.test(jobId)) continue;
    if (!memberToMode.has(jobId)) {
      errors.push(`job Stage 10 sin modo mapeado: ${jobId}`);
    }
  }
  for (const [mode, members] of Object.entries(STAGE10_TOPOLOGY)) {
    const aggregator = jobsMap[mode];
    if (!aggregator) continue;
    const needs = asArray(aggregator.needs);
    const expected = asArray(members);
    if (
      JSON.stringify([...needs].sort()) !== JSON.stringify([...expected].sort())
    ) {
      errors.push(
        `${mode}: needs ${JSON.stringify(needs)} != members ${JSON.stringify(expected)}`
      );
    }
  }
  const root = jobsMap['deploy-production'];
  if (root) {
    const rootNeeds = asArray(root.needs);
    for (const mode of Object.keys(STAGE10_TOPOLOGY)) {
      if (!rootNeeds.includes(mode)) {
        errors.push(`deploy-production.needs sin agregador ${mode}`);
      }
    }
    for (const member of memberToMode.keys()) {
      if (Object.prototype.hasOwnProperty.call(STAGE11_TOPOLOGY, member))
        continue;
      if (rootNeeds.includes(member)) {
        errors.push(
          `deploy-production.needs engancha job individual ${member} (debe enganchar solo agregadores)`
        );
      }
    }
    const visited = new Set();
    const stack = asArray(root.needs).map((job) => [job, []]);
    while (stack.length > 0) {
      const [current, trail] = stack.pop();
      if (current === 'deploy-production') {
        errors.push(
          `ciclo detectado hacia deploy-production: ${[...trail, current].join(' -> ')}`
        );
        continue;
      }
      if (visited.has(current)) continue;
      visited.add(current);
      const deps = asArray(jobsMap[current]?.needs);
      for (const dep of deps) {
        stack.push([dep, [...trail, current]]);
      }
    }
  }
  return errors;
}

/**
 * Verifica la topologia Stage 11 sobre los jobs del workflow:
 * - todos los modos definidos en `STAGE11_TOPOLOGY` existen en el script;
 * - cada job Stage 11 del workflow esta mapeado a exactamente un modo;
 * - cada member job del mapeo existe en el workflow;
 * - cada agregador `stage11-*` declara `needs` igual a sus members;
 * - `deploy-production.needs` incluye el agregador raiz (`stage11-complete`) y
 *   ningun member job;
 * - no hay ciclo hacia `deploy-production`.
 *
 * @param {{ jobs: Record<string, { needs?: string | string[] }> }} input
 * @returns {string[]} errores de topologia (vacio = OK)
 */
export function validateStage11Topology({ jobs = {} } = {}) {
  const errors = [];
  const jobsMap = jobs ?? {};
  const memberToMode = new Map();
  for (const [mode, members] of Object.entries(STAGE11_TOPOLOGY)) {
    if (!(mode in DISABLED_JOBS) || !(mode in MODE_LABELS)) {
      errors.push(`${mode}: modo no definido en el agregador`);
    }
    if (!Array.isArray(members) || members.length === 0) {
      errors.push(`${mode}: modo sin member jobs`);
    }
    for (const member of asArray(members)) {
      if (memberToMode.has(member)) {
        errors.push(
          `${member}: mapeado a mas de un modo (${memberToMode.get(member)}, ${mode})`
        );
      } else {
        memberToMode.set(member, mode);
      }
      if (!Object.prototype.hasOwnProperty.call(jobsMap, member)) {
        errors.push(
          `${mode}: member job inexistente en el workflow: ${member}`
        );
      }
    }
  }
  for (const jobId of Object.keys(jobsMap)) {
    if (!STAGE11_JOB_RE.test(jobId)) continue;
    if (!memberToMode.has(jobId)) {
      errors.push(`job Stage 11 sin modo mapeado: ${jobId}`);
    }
  }
  for (const [mode, members] of Object.entries(STAGE11_TOPOLOGY)) {
    const aggregator = jobsMap[mode];
    if (!aggregator) continue;
    const needs = asArray(aggregator.needs);
    const expected = asArray(members);
    if (
      JSON.stringify([...needs].sort()) !== JSON.stringify([...expected].sort())
    ) {
      errors.push(
        `${mode}: needs ${JSON.stringify(needs)} != members ${JSON.stringify(expected)}`
      );
    }
  }
  const root = jobsMap['deploy-production'];
  if (root) {
    const rootNeeds = asArray(root.needs);
    const nestedModes = new Set(
      Object.values(STAGE11_TOPOLOGY).flatMap((members) => asArray(members))
    );
    const rootModes = Object.keys(STAGE11_TOPOLOGY).filter(
      (mode) => !nestedModes.has(mode)
    );
    for (const mode of rootModes) {
      if (!rootNeeds.includes(mode)) {
        errors.push(`deploy-production.needs sin agregador raiz ${mode}`);
      }
    }
    for (const mode of Object.keys(STAGE11_TOPOLOGY)) {
      if (rootModes.includes(mode)) continue;
      if (rootNeeds.includes(mode)) {
        errors.push(
          `deploy-production.needs engancha sub-agregador ${mode} (debe enganchar solo raiz)`
        );
      }
    }
    for (const member of memberToMode.keys()) {
      if (Object.prototype.hasOwnProperty.call(STAGE11_TOPOLOGY, member))
        continue;
      if (rootNeeds.includes(member)) {
        errors.push(
          `deploy-production.needs engancha job individual ${member} (debe enganchar solo agregadores)`
        );
      }
    }
    const visited = new Set();
    const stack = asArray(root.needs).map((job) => [job, []]);
    while (stack.length > 0) {
      const [current, trail] = stack.pop();
      if (current === 'deploy-production') {
        errors.push(
          `ciclo detectado hacia deploy-production: ${[...trail, current].join(' -> ')}`
        );
        continue;
      }
      if (visited.has(current)) continue;
      visited.add(current);
      const deps = asArray(jobsMap[current]?.needs);
      for (const dep of deps) {
        stack.push([dep, [...trail, current]]);
      }
    }
  }
  return errors;
}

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
    ['attest', ['pull_request', 'merge_group', 'workflow_dispatch']],
  ]),
  'build-substage': new Map([['validate', ['pull_request']]]),
};

/**
 * Jobs de testing con path-scoping por área (solo postbuild-tests).
 * `server`: corre si cambió server o shared; `client`: si cambió client o
 * shared. Un skipped solo se autoriza cuando el área propia NO está en ámbito.
 */
const SCOPED_TESTING_JOBS = new Map([
  ['test-integration', 'server'],
  ['test-smoke', 'server'],
  ['image-boot-smoke', 'server'],
  ['contract-pact', 'server'],
  ['contract-pact-consumer', 'client'],
  ['a11y-gate', 'client'],
  ['visual-regression', 'client'],
  ['e2e-critical', 'client'],
]);

/** Gates de seguridad post-build, path-scoped a `server`/`shared`. */
const SCOPED_SECURITY_JOBS = new Map([
  ['security-functional', 'server'],
  ['schemathesis-blackbox', 'server'],
  ['zap-baseline', 'server'],
  ['image-secret-scan', 'server'],
  ['container-hardening', 'server'],
]);

/** Jobs de análisis path-scoped (solo postbuild-analysis). */
const SCOPED_ANALYSIS_JOBS = new Map([
  ['client-sonarqube', 'client'],
  ['server-sonarqube', 'server'],
]);

/**
 * Skips condicionales autorizados por flags (Stage 8). `stage8-performance`:
 * `performance-autoscaling-validation` solo existe si producción tiene HPA
 * (`PROD_HPA_ENABLED == 'true'`); sin HPA el job se salta y el agregador lo
 * acepta como N/A declarado.
 */
const CONDITIONAL_SKIP_FLAGS = {
  'stage8-performance': new Map([
    [
      'performance-autoscaling-validation',
      (flags) => flags.prodHpaEnabled !== 'true',
    ],
    [
      'performance-lighthouse-budget',
      (flags) => flags.frontendEnabled !== 'true',
    ],
    [
      'performance-rate-limit-load',
      (flags) => flags.rateLimitActive !== 'true',
    ],
  ]),
  'stage11-monitoring': new Map([
    [
      'cd-stage11-runtime-security-falco',
      (flags) => flags.btfAvailable !== 'true',
    ],
    [
      'cd-stage11-rum-core-web-vitals',
      (flags) => flags.frontendEnabled !== 'true',
    ],
    [
      'cd-stage11-auto-remediation-ecs',
      (flags) => flags.awsAvailable !== 'true',
    ],
    [
      'cd-stage11-incident-response-alerting',
      (flags) => flags.awsAvailable !== 'true',
    ],
  ]),
};

const MODE_LABELS = {
  'postbuild-tests': 'POSTBUILD TESTS',
  'postbuild-security': 'POSTBUILD SECURITY',
  'postbuild-analysis': 'POSTBUILD ANALYSIS',
  'ci-complete': 'CI COMPLETE',
  'build-security': 'BUILD SECURITY',
  'build-quality': 'BUILD QUALITY',
  'build-substage': 'BUILD SUBSTAGE',
  'build-complete': 'BUILD COMPLETE',
  'stage5-packaging': 'STAGE 5 PACKAGING',
  'stage5-security': 'STAGE 5 SECURITY',
  artifact: 'ARTIFACT & SIGN',
  'stage6-testing': 'STAGE 6 TESTING',
  'stage6-security': 'STAGE 6 SECURITY',
  'stage6-governance': 'STAGE 6 GOVERNANCE',
  'stage7-testing': 'STAGE 7 TESTING',
  'stage7-acceptance': 'STAGE 7 ACCEPTANCE',
  'stage7-security': 'STAGE 7 SECURITY',
  'stage7-quality': 'STAGE 7 QUALITY',
  'stage7-complete': 'STAGE 7 COMPLETE',
  'stage8-performance': 'STAGE 8 PERFORMANCE',
  'stage8-complete': 'STAGE 8 COMPLETE',
  'stage9-testing': 'STAGE 9 TESTING',
  'stage9-performance': 'STAGE 9 PERFORMANCE',
  'stage9-governance': 'STAGE 9 GOVERNANCE',
  'stage9-security': 'STAGE 9 SECURITY',
  'stage9-complete': 'STAGE 9 COMPLETE',
  'stage10-deploy-preconditions': 'STAGE 10 DEPLOY PRECONDITIONS',
  'stage10-deploy-iac': 'STAGE 10 DEPLOY IAC',
  'stage10-deploy-db': 'STAGE 10 DEPLOY DB',
  'stage10-deploy-strategy': 'STAGE 10 DEPLOY STRATEGY',
  'stage10-deploy-analysis': 'STAGE 10 DEPLOY ANALYSIS',
  'stage10-deploy-cdn': 'STAGE 10 DEPLOY CDN',
  'stage10-deploy-testing': 'STAGE 10 DEPLOY TESTING',
  'stage10-deploy-governance': 'STAGE 10 DEPLOY GOVERNANCE',
  'stage11-monitoring': 'STAGE 11 MONITORING',
  'stage11-complete': 'STAGE 11 COMPLETE',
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
 * @param {{client?: string, server?: string, shared?: string}} [areas]
 * @param {string} [event] `github.event_name`
 * @param {{sonarEnabled?: string, forkPr?: string}} [flags]
 * @returns {boolean}
 */
function isSkipAuthorized(
  mode,
  job,
  areas = {},
  event = '',
  flags = {},
  needs = {}
) {
  const disabled = DISABLED_JOBS[mode];
  if (disabled?.has(job)) return true;
  const conditional = CONDITIONAL_SKIP_FLAGS[mode]?.get(job);
  if (conditional && conditional(flags)) return true;
  // Si build-complete (o build) falló/se saltó, los postbuild jobs que dependen
  // de él se salten (no fallan) — el skip es consecuencia de la dependencia.
  const buildCompleteFailed =
    needs?.['build-complete']?.result !== 'success' &&
    needs?.['build-complete']?.result !== undefined;
  const buildFailed =
    needs?.['build']?.result !== 'success' &&
    needs?.['build']?.result !== undefined;
  if (buildCompleteFailed || buildFailed) {
    if (SCOPED_TESTING_JOBS.has(job) || SCOPED_SECURITY_JOBS.has(job))
      return true;
  }
  const testingScope = SCOPED_TESTING_JOBS.get(job);
  if (mode === 'postbuild-tests' && testingScope) {
    const areaChanged = testingScope === 'client' ? areas.client : areas.server;
    return !(inScope(areaChanged) || inScope(areas.shared));
  }
  const securityScope = SCOPED_SECURITY_JOBS.get(job);
  if (mode === 'postbuild-security' && securityScope) {
    const areaChanged =
      securityScope === 'client' ? areas.client : areas.server;
    return !(inScope(areaChanged) || inScope(areas.shared));
  }
  const analysisScope = SCOPED_ANALYSIS_JOBS.get(job);
  if (mode === 'postbuild-analysis' && analysisScope) {
    // Sin token/host (`SONAR_ENABLED` apagado) o en fork-PR (sin secrets) el
    // skip es el comportamiento esperado, no un gate evadido.
    if (flags.forkPr === 'true') return true;
    if (flags.sonarEnabled !== 'true') return true;
    const areaChanged =
      analysisScope === 'client' ? areas.client : areas.server;
    return !(inScope(areaChanged) || inScope(areas.shared));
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
 * @param {'postbuild-tests'|'postbuild-security'|'postbuild-analysis'|'ci-complete'|'build-security'|'build-quality'|'build-substage'|'build-complete'|'stage5-packaging'|'stage5-security'|'artifact'|'stage6-testing'|'stage6-security'|'stage6-governance'|'stage7-testing'|'stage7-acceptance'|'stage7-security'|'stage7-quality'|'stage7-complete'|'stage8-performance'|'stage8-complete'|'stage9-testing'|'stage9-performance'|'stage9-governance'|'stage9-security'|'stage9-complete'|'stage10-deploy-preconditions'|'stage10-deploy-iac'|'stage10-deploy-db'|'stage10-deploy-strategy'|'stage10-deploy-analysis'|'stage10-deploy-cdn'|'stage10-deploy-testing'|'stage10-deploy-governance'} input.mode
 * @param {Record<string, {result?: string}>} input.needs
 * @param {string} [input.event] `github.event_name` (solo build-security)
 * @param {string} [input.sonarEnabled] `vars.SONAR_ENABLED` (postbuild-analysis)
 * @param {string} [input.forkPr] `pull_request.head.repo.fork` (postbuild-analysis)
 * @param {string} [input.prodHpaEnabled] `vars.PROD_HPA_ENABLED` (stage8-performance)
 * @param {string} [input.frontendEnabled] `vars.FRONTEND_ENABLED` (stage8-performance)
 * @param {string} [input.rateLimitActive] `vars.RATE_LIMIT_LOAD_ACTIVE` (stage8-performance)
 * @param {string} [input.btfAvailable] `vars.BTF_AVAILABLE` (stage11-monitoring)
 * @returns {string[]} entradas problemáticas (`<job>: <result>`)
 */
export function evaluateStageAggregator({
  mode,
  needs,
  event = '',
  sonarEnabled = '',
  forkPr = '',
  prodHpaEnabled = '',
  frontendEnabled = '',
  rateLimitActive = '',
  btfAvailable = '',
  awsAvailable = '',
}) {
  const areas = needs?.['repo-discovery']?.outputs ?? {};

  return Object.entries(needs ?? {}).flatMap(([job, value]) => {
    const result = value?.result;
    if (result === 'success') return [];
    if (
      result === 'skipped' &&
      isSkipAuthorized(
        mode,
        job,
        areas,
        event,
        {
          sonarEnabled,
          forkPr,
          prodHpaEnabled,
          frontendEnabled,
          rateLimitActive,
          btfAvailable,
          awsAvailable,
        },
        needs
      )
    )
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
    sonarEnabled: process.env.SONAR_ENABLED ?? '',
    forkPr: process.env.FORK_PR ?? '',
    prodHpaEnabled: process.env.PROD_HPA_ENABLED ?? '',
    frontendEnabled: process.env.FRONTEND_ENABLED ?? '',
    rateLimitActive: process.env.RATE_LIMIT_LOAD_ACTIVE ?? '',
    btfAvailable: process.env.BTF_AVAILABLE ?? '',
    awsAvailable: process.env.AWS_ROLE_ARN ? 'true' : '',
  });

  if (problematic.length > 0) {
    console.error(
      `❌ Entrada no-success en el stage ${MODE_LABELS[mode]} (failure, cancelled o skip no autorizado):`
    );
    for (const line of problematic) console.error(`   ${line}`);
    console.error(
      '   Un skip solo se tolera si el job está desactivado por diseño, si (postbuild-tests/postbuild-security/postbuild-analysis) el área no cambió, ' +
        'si (postbuild-analysis) el flip Sonar está apagado o el PR viene de un fork, o si (build-security) el evento es pull_request.'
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
