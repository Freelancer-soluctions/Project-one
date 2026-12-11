// scripts/ci/workflow-polling-budget.test.mjs
// Fija el acoplamiento entre los timeouts de `build.yml` y el polling de los
// gates que esperan su run (Stage 4 en `ci.yml`, Stage 5 en
// `stage5-packaging.yml`, gate pre-deploy de Stage 6 en `deploy.yml`).
// Si alguien sube un `timeout-minutes` en la cadena crítica de Build, este
// test falla y obliga a subir `BUILD_POLL_MINUTES` en vez de dejar que un
// build lento se convierta en un falso rojo (o en un gate fail-closed por
// esperar de menos).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..'
);
const WORKFLOWS = path.join(ROOT, '.github', 'workflows');

const loadWorkflow = (file) =>
  parse(readFileSync(path.join(WORKFLOWS, file), 'utf8'));

const needsOf = (job) =>
  Array.isArray(job.needs) ? job.needs : job.needs ? [job.needs] : [];

/**
 * Peor caso de wall-time de un workflow: la cadena de `needs` más larga,
 * sumando el `timeout-minutes` de cada job de la cadena. Es el tiempo máximo
 * que puede tardar el run en llegar a `completed` con todos los jobs verdes.
 */
function criticalPathMinutes(workflow) {
  const jobs = workflow.jobs ?? {};
  const memo = new Map();
  const visiting = new Set();

  const worst = (id) => {
    if (memo.has(id)) return memo.get(id);
    if (visiting.has(id)) throw new Error(`ciclo en needs: ${id}`);
    if (!jobs[id]) throw new Error(`needs apunta a un job inexistente: ${id}`);

    const timeout = jobs[id]['timeout-minutes'];
    if (typeof timeout !== 'number') {
      throw new Error(
        `job ${id} sin timeout-minutes: el cálculo no puede ser fail-open`
      );
    }

    visiting.add(id);
    const value = timeout + Math.max(0, ...needsOf(jobs[id]).map(worst));
    visiting.delete(id);
    memo.set(id, value);
    return value;
  };

  return Math.max(0, ...Object.keys(jobs).map(worst));
}

/** Todos los `BUILD_POLL_MINUTES` declarados en el job (step o job `env`). */
function pollMinutesOf(job) {
  const found = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      if (key === 'BUILD_POLL_MINUTES') found.push(Number(value));
      else walk(value);
    }
  };
  walk(job);
  return found;
}

/** Strings de todos los `run:` del job, para verificar el intervalo del loop. */
function runScriptsOf(job) {
  const scripts = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      if (key === 'run' && typeof value === 'string') scripts.push(value);
      else walk(value);
    }
  };
  walk(job);
  return scripts;
}

const build = loadWorkflow('build.yml');
const deploy = loadWorkflow('deploy.yml');
const stage5 = loadWorkflow('stage5-packaging.yml');
const buildWorstCase = criticalPathMinutes(build);

const pollingGates = [
  ['Stage 5 (transfer-gate, workflow activo)', stage5.jobs?.['transfer-gate']],
  ['Stage 6 (transfer-gate, pre-deploy)', deploy.jobs?.['transfer-gate']],
];

describe.each(pollingGates)('%s', (_name, job) => {
  it('existe y declara un único BUILD_POLL_MINUTES', () => {
    expect(job, 'el job que espera a Build debe existir').toBeTruthy();
    const polls = pollMinutesOf(job);
    expect(polls).toHaveLength(1);
    expect(Number.isInteger(polls[0])).toBe(true);
    expect(polls[0]).toBeGreaterThan(0);
  });

  it('cubre el peor caso de build.yml', () => {
    expect(pollMinutesOf(job)[0]).toBeGreaterThanOrEqual(buildWorstCase);
  });

  it('deja margen de arranque por encima del polling en su timeout-minutes', () => {
    expect(job['timeout-minutes']).toBeGreaterThanOrEqual(
      pollMinutesOf(job)[0] + 5
    );
  });

  it('deriva los intentos del presupuesto con el mismo intervalo (1 intento / 20 s)', () => {
    const scripts = runScriptsOf(job).join('\n');
    expect(scripts).toContain('BUILD_POLL_MINUTES * 3');
    expect(scripts).toContain('sleep 20');
  });
});

// Stage 4 (image-boot-smoke) ya no hace polling: consume el artifact del mismo run
// via reusable workflow (Opcion B). Solo Stage 5 (transfer-gate) conserva polling.

it('todos los jobs de build.yml tienen timeout-minutes (cálculo completo, no parcial)', () => {
  for (const [id, job] of Object.entries(build.jobs ?? {})) {
    expect(typeof job['timeout-minutes'], `job ${id}`).toBe('number');
  }
});

it('todos los jobs de stage5-packaging.yml tienen timeout-minutes', () => {
  for (const [id, job] of Object.entries(stage5.jobs ?? {})) {
    expect(typeof job['timeout-minutes'], `job ${id}`).toBe('number');
  }
});

it('Stage 5 es un workflow activo: publica en push a main y admite dispatch manual', () => {
  // El gate tiene que correr de verdad: `deploy.yml` está `disabled_manually`
  // en GitHub, así que Stage 5 vive en su propio workflow habilitable.
  expect(stage5.on.push.branches).toContain('main');
  expect(stage5.on).toHaveProperty('workflow_dispatch');
});
