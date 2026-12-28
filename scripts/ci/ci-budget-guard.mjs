#!/usr/bin/env node

// ============================================================================
// ci-budget-guard.mjs — presupuesto de CI de GitHub Actions (Stage 7, change
// `ci-stage7-ci-budget-guard`).
// ============================================================================
// Bloqueante desde día 1. Reglas:
//   - Repo público: runners estándar gratis → pasa automáticamente (exit 0).
//   - Repo privado: $12/mes a $0.006/min Linux 2-core ≈ 2.000 min/mes.
//   - Cada job se redondea hacia arriba al minuto (modelo de pricing).
//   - Fail-closed: si no se puede determinar visibilidad/uso en repo privado,
//     falla (exit 1).
//
// Uso: node scripts/ci/ci-budget-guard.mjs
// Entrada (env):
//   GITHUB_REPOSITORY, GITHUB_TOKEN, GITHUB_RUN_ID
//   REPO_VISIBILITY (opcional, evita la llamada a la API)
//   USAGE_MINUTES (opcional, override de minutos usados del mes)
//   PLANNED_MINUTES (opcional, minutos del run actual; default 35)
//
// Cross-stage (change `ci-budget-cross-stage`): contabiliza los trabajos
// programados de Stage 8/11 (soak, synthetic, Prowler, rescan, mutation) y
// falla si su total mensual excede CROSS_STAGE_MONTHLY_BUDGET_MINUTES.
// Semántica de visibilidad (misma que Stage 7): repo público → runners
// estándar gratis → el total cross-stage se reporta como informativo;
// repo privado → fail-closed si el total excede el límite.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CROSS_STAGE_MONTHLY_BUDGET_MINUTES,
  budgetEntry,
} from './digest-rescan.mjs';
import {
  DAYS_PER_MONTH,
  extractCron,
  parseCronRunsPerDay,
} from './synthetic-monitoring-probe.mjs';

export const PRIVATE_MONTHLY_BUDGET_USD = 12;
export const PRIVATE_PRICE_PER_MINUTE_USD = 0.006;
export const PRIVATE_MONTHLY_MINUTES = Math.floor(
  PRIVATE_MONTHLY_BUDGET_USD / PRIVATE_PRICE_PER_MINUTE_USD
);
export const DEFAULT_PLANNED_MINUTES = 35;

const RESCAN_BUDGET_ENTRY = budgetEntry();

/**
 * Trabajos programados cross-stage (Stage 8/11) que consumen minutos del
 * presupuesto mensual. `minutesPerRun` es el peor caso por ejecución del
 * workflow (suma de `timeout-minutes` de sus jobs); el cron y el timeout se
 * contrastan con los ficheros reales en `crossStageEntries` (los ficheros
 * son la fuente de verdad; la tabla aporta el nombre semántico y el peor
 * caso por job que el fichero no expresa).
 *
 * @type {ReadonlyArray<{name: string, workflow: string, cron: string, timeoutMinutes: number, jobsPerRun: number, minutesPerRun: number}>}
 */
export const CROSS_STAGE_JOBS = [
  {
    name: 'soak-performance',
    workflow: '.github/workflows/stage8-soak.yml',
    cron: '0 3 * * 0',
    timeoutMinutes: 360,
    jobsPerRun: 2,
    minutesPerRun: 365,
  },
  {
    name: 'synthetic-monitoring',
    workflow: '.github/workflows/synthetic-monitoring.yml',
    cron: '0 */6 * * *',
    timeoutMinutes: 15,
    jobsPerRun: 1,
    minutesPerRun: 15,
  },
  {
    name: 'prowler-scheduled',
    workflow: '.github/workflows/scheduled-security.yml',
    cron: '0 3 * * 1',
    timeoutMinutes: 30,
    jobsPerRun: 1,
    minutesPerRun: 30,
  },
  {
    name: RESCAN_BUDGET_ENTRY.job,
    workflow: '.github/workflows/trivy-digest-daily.yml',
    cron: RESCAN_BUDGET_ENTRY.cron,
    timeoutMinutes: 10,
    jobsPerRun: 1,
    minutesPerRun: RESCAN_BUDGET_ENTRY.minutesPerRun,
  },
  {
    name: 'coverage-mutation-nightly',
    workflow: '.github/workflows/coverage-mutation-nightly.yml',
    cron: '17 2 * * *',
    timeoutMinutes: 300,
    jobsPerRun: 1,
    minutesPerRun: 300,
  },
];

export const WORKFLOWS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '.github',
  'workflows'
);

/**
 * Redondea segundos al minuto hacia arriba (pricing de GitHub Actions).
 *
 * @param {number} seconds
 * @returns {number}
 */
export function roundUpMinutes(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.ceil(seconds / 60);
}

/**
 * Minutos facturables a partir de milisegundos facturables.
 *
 * @param {number} ms
 * @returns {number}
 */
export function billableMinutesFromMs(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return roundUpMinutes(ms / 1000);
}

/**
 * Evalúa el presupuesto de CI.
 *
 * @param {object} input
 * @param {'public'|'private'|string} input.visibility
 * @param {number} [input.usedMinutes]
 * @param {number} [input.plannedMinutes]
 * @param {number} [input.monthlyBudgetUsd]
 * @param {number} [input.pricePerMinuteUsd]
 * @param {number} [input.monthlyMinutes]
 * @returns {{ok: boolean, mode: string, limitMinutes: number|null, projectedMinutes: number, projectedUsd: number|null, detail: string}}
 */
export function evaluateCiBudget({
  visibility,
  usedMinutes = 0,
  plannedMinutes = 0,
  monthlyBudgetUsd = PRIVATE_MONTHLY_BUDGET_USD,
  pricePerMinuteUsd = PRIVATE_PRICE_PER_MINUTE_USD,
  monthlyMinutes,
}) {
  if (visibility === 'public') {
    return {
      ok: true,
      mode: 'public',
      limitMinutes: null,
      projectedMinutes: 0,
      projectedUsd: null,
      detail:
        'repositorio público: runners estándar gratis, presupuesto no aplica (pass-through)',
    };
  }

  if (visibility !== 'private') {
    return {
      ok: false,
      mode: 'unknown',
      limitMinutes: null,
      projectedMinutes: 0,
      projectedUsd: null,
      detail: `visibilidad desconocida (${String(visibility)}): fail-closed`,
    };
  }

  const perMinute =
    Number.isFinite(pricePerMinuteUsd) && pricePerMinuteUsd > 0
      ? pricePerMinuteUsd
      : PRIVATE_PRICE_PER_MINUTE_USD;
  const budgetUsd =
    Number.isFinite(monthlyBudgetUsd) && monthlyBudgetUsd > 0
      ? monthlyBudgetUsd
      : PRIVATE_MONTHLY_BUDGET_USD;
  const limitMinutes =
    Number.isFinite(monthlyMinutes) && monthlyMinutes > 0
      ? Math.floor(monthlyMinutes)
      : Math.floor(budgetUsd / perMinute);

  const used =
    Number.isFinite(usedMinutes) && usedMinutes > 0
      ? Math.ceil(usedMinutes)
      : 0;
  const planned =
    Number.isFinite(plannedMinutes) && plannedMinutes > 0
      ? Math.ceil(plannedMinutes)
      : 0;
  const projectedMinutes = used + planned;
  const projectedUsd = Number((projectedMinutes * perMinute).toFixed(4));

  if (projectedMinutes > limitMinutes) {
    return {
      ok: false,
      mode: 'private',
      limitMinutes,
      projectedMinutes,
      projectedUsd,
      detail: `presupuesto privado excedido: ${projectedMinutes} min > ${limitMinutes} min ($${budgetUsd}/mes, $${perMinute}/min)`,
    };
  }

  return {
    ok: true,
    mode: 'private',
    limitMinutes,
    projectedMinutes,
    projectedUsd,
    detail: `presupuesto privado OK: ${projectedMinutes} min <= ${limitMinutes} min ($${budgetUsd}/mes, $${perMinute}/min)`,
  };
}

/**
 * Disparos por mes de una expresión cron de 5 campos.
 *
 * - `dow` específico → semanal: floor(DAYS_PER_MONTH / 7) = 4 semanas.
 * - `dow = '*'` y `dom` específico → 1 disparo por cada día listado.
 * - ambos `*` → DAYS_PER_MONTH (diario).
 *
 * @param {string} cron
 * @returns {number}
 */
export function parseCronRunsPerMonth(cron) {
  const fields = String(cron || '')
    .trim()
    .split(/\s+/);
  if (fields.length !== 5) throw new Error(`cron inválido: ${cron}`);
  const [, , domField, , dowField] = fields;
  const runsPerDay = parseCronRunsPerDay(cron);
  let daysPerMonth;
  if (dowField !== '*') {
    daysPerMonth = Math.floor(DAYS_PER_MONTH / 7);
  } else if (domField !== '*') {
    daysPerMonth = domField
      .split(',')
      .filter((part) => /^\d+$/.test(part.trim())).length;
    if (daysPerMonth === 0) {
      throw new Error(`campo de día del mes inválido: ${domField}`);
    }
  } else {
    daysPerMonth = DAYS_PER_MONTH;
  }
  return runsPerDay * daysPerMonth;
}

/**
 * Deriva las entradas de presupuesto cross-stage leyendo los workflows
 * reales (cron y `timeout-minutes` del fichero = fuente de verdad).
 * Fail-closed: workflow ausente o sin cron/timeout determinable → lanza.
 *
 * @param {string} workflowsDir directorio con los ficheros `.github/workflows`
 * @param {ReadonlyArray<object>} [jobs] tabla a comprobar (default CROSS_STAGE_JOBS)
 * @returns {Array<object>} entradas con cron, timeoutMinutes, minutesPerRun, runsPerMonth y monthlyMinutes
 */
export function crossStageEntries(workflowsDir, jobs = CROSS_STAGE_JOBS) {
  if (!Array.isArray(jobs) || jobs.length === 0) {
    throw new Error('lista de trabajos cross-stage vacía: fail-closed');
  }
  return jobs.map((job) => {
    const relative = String(job.workflow).replace(/^\.\//, '');
    // Los workflows de GitHub son planos en .github/workflows (sin
    // subdirectorios): se resuelve por nombre de fichero dentro del dir.
    const fileName = relative.split('/').pop();
    const absolute = path.join(workflowsDir, fileName);
    if (!fs.existsSync(absolute)) {
      throw new Error(
        `workflow no encontrado para presupuesto cross-stage: ${job.workflow}`
      );
    }
    const text = fs.readFileSync(absolute, 'utf8');
    const cron = extractCron(text) || job.cron;
    if (!cron) {
      throw new Error(`cron no declarado en ${job.workflow}: fail-closed`);
    }
    const timeoutMatches =
      text.match(/^\s*timeout-minutes:\s*(\d+)\s*$/gm) || [];
    const timeoutMinutes =
      timeoutMatches.length === 1
        ? Number(timeoutMatches[0].match(/(\d+)/)[1])
        : job.timeoutMinutes;
    if (!Number.isFinite(timeoutMinutes) || timeoutMinutes <= 0) {
      throw new Error(
        `timeout-minutes no determinable en ${job.workflow}: fail-closed`
      );
    }
    const minutesPerRun = job.minutesPerRun ?? timeoutMinutes;
    const runsPerMonth = parseCronRunsPerMonth(cron);
    return {
      ...job,
      cron,
      timeoutMinutes,
      minutesPerRun,
      runsPerMonth,
      monthlyMinutes: minutesPerRun * runsPerMonth,
    };
  });
}

/**
 * Evalúa el presupuesto cross-stage: suma los minutos mensuales de los
 * trabajos programados de Stage 8/11 y falla si exceden el límite.
 * Fail-closed: sin trabajos que contabilizar → ok=false.
 *
 * @param {ReadonlyArray<{name: string, monthlyMinutes: number}>} entries
 * @param {number} [limitMinutes]
 * @returns {{ok: boolean, total: number, limit: number, exceededBy: number, jobs: ReadonlyArray<object>, detail: string}}
 */
export function evaluateCrossStageBudget(
  entries,
  limitMinutes = CROSS_STAGE_MONTHLY_BUDGET_MINUTES
) {
  const limit =
    Number.isFinite(limitMinutes) && limitMinutes > 0
      ? Math.floor(limitMinutes)
      : CROSS_STAGE_MONTHLY_BUDGET_MINUTES;
  if (!Array.isArray(entries) || entries.length === 0) {
    return {
      ok: false,
      total: 0,
      limit,
      exceededBy: 0,
      jobs: [],
      detail:
        'presupuesto cross-stage: sin trabajos que contabilizar: fail-closed',
    };
  }
  const total = entries.reduce(
    (sum, job) => sum + (Number(job.monthlyMinutes) || 0),
    0
  );
  const ok = total <= limit;
  return {
    ok,
    total,
    limit,
    exceededBy: ok ? 0 : total - limit,
    jobs: entries,
    detail: ok
      ? `presupuesto cross-stage OK: ${total} min/mes <= ${limit} min/mes (${entries.length} trabajos)`
      : `presupuesto cross-stage excedido: ${total} min/mes > ${limit} min/mes (+${total - limit} min, ${entries.length} trabajos)`,
  };
}

/**
 * GET JSON a la API de GitHub.
 *
 * @param {typeof fetch} fetchImpl
 * @param {string} url
 * @param {string} token
 * @returns {Promise<any>}
 */
export async function fetchGitHubJson(fetchImpl, url, token) {
  const response = await fetchImpl(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'project-one-ci-budget-guard',
    },
  });
  if (!response.ok) {
    throw new Error(`${url} -> HTTP ${response.status}`);
  }
  return response.json();
}

/**
 * Detecta la visibilidad del repositorio (public/private) vía API.
 *
 * @param {{fetchImpl?: typeof fetch, repo: string, token: string}} params
 * @returns {Promise<'public'|'private'>}
 */
export async function detectRepoVisibility({ fetchImpl = fetch, repo, token }) {
  if (!repo) throw new Error('GITHUB_REPOSITORY vacío');
  if (!token) throw new Error('GITHUB_TOKEN vacío');
  const data = await fetchGitHubJson(
    fetchImpl,
    `https://api.github.com/repos/${repo}`,
    token
  );
  if (data.visibility === 'public' || data.visibility === 'private') {
    return data.visibility;
  }
  if (typeof data.private === 'boolean') {
    return data.private ? 'private' : 'public';
  }
  throw new Error('visibilidad no presente en la respuesta de la API');
}

/**
 * Minutos consumidos del mes vía API de billing (org o usuario).
 *
 * @param {{fetchImpl?: typeof fetch, repo: string, token: string}} params
 * @returns {Promise<number>}
 */
export async function fetchMonthlyUsedMinutes({
  fetchImpl = fetch,
  repo,
  token,
}) {
  if (!repo) throw new Error('GITHUB_REPOSITORY vacío');
  if (!token) throw new Error('GITHUB_TOKEN vacío');
  const [owner] = repo.split('/');
  const urls = [
    `https://api.github.com/orgs/${owner}/settings/billing/actions`,
    `https://api.github.com/users/${owner}/settings/billing/actions`,
  ];
  const failures = [];
  for (const url of urls) {
    try {
      const data = await fetchGitHubJson(fetchImpl, url, token);
      if (typeof data.total_minutes_used === 'number') {
        return data.total_minutes_used;
      }
      failures.push(`${url}: sin total_minutes_used`);
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
  }
  throw new Error(`no se pudo leer el uso mensual: ${failures.join('; ')}`);
}

/**
 * Resuelve el veredicto con las entradas del entorno.
 *
 * @param {object} input
 * @param {Record<string, string | undefined>} input.env
 * @param {typeof fetch} [input.fetchImpl]
 * @param {ReadonlyArray<object>|null} [input.crossStage] entradas cross-stage; si se omiten no se evalúa
 * @returns {Promise<{ok: boolean, detail: string, visibility: string, usedMinutes: number, plannedMinutes: number, crossStage?: object}>}
 */
export async function runBudgetGuard({
  env = process.env,
  fetchImpl = fetch,
  crossStage = null,
}) {
  const repo = env.GITHUB_REPOSITORY || '';
  const token = env.GITHUB_TOKEN || '';
  const plannedRaw = Number(env.PLANNED_MINUTES || DEFAULT_PLANNED_MINUTES);
  const plannedMinutes =
    Number.isFinite(plannedRaw) && plannedRaw > 0
      ? Math.ceil(plannedRaw)
      : DEFAULT_PLANNED_MINUTES;

  let visibility = (env.REPO_VISIBILITY || '').toLowerCase();
  if (!visibility) {
    visibility = await detectRepoVisibility({ fetchImpl, repo, token });
  }

  let verdict;
  let usedMinutes = 0;
  if (visibility === 'public') {
    verdict = evaluateCiBudget({ visibility, plannedMinutes });
  } else {
    if (
      env.USAGE_MINUTES !== undefined &&
      env.USAGE_MINUTES !== '' &&
      Number.isFinite(Number(env.USAGE_MINUTES))
    ) {
      usedMinutes = Number(env.USAGE_MINUTES);
    } else {
      usedMinutes = await fetchMonthlyUsedMinutes({ fetchImpl, repo, token });
    }
    verdict = evaluateCiBudget({
      visibility,
      usedMinutes,
      plannedMinutes,
    });
  }

  const base = { ...verdict, visibility, usedMinutes, plannedMinutes };
  if (!crossStage) return base;

  const cross = evaluateCrossStageBudget(crossStage);
  const enforced = visibility === 'private';
  if (enforced && !cross.ok) {
    return {
      ...base,
      ok: false,
      crossStage: cross,
      detail: `${base.detail} | ${cross.detail}`,
    };
  }
  const advisory = enforced
    ? ''
    : ' (informativo: repo público, runners gratis)';
  return {
    ...base,
    crossStage: cross,
    detail: `${base.detail} | ${cross.detail}${advisory}`,
  };
}

async function main() {
  try {
    const crossStage = crossStageEntries(WORKFLOWS_DIR);
    const result = await runBudgetGuard({ env: process.env, crossStage });
    const icon = result.ok ? '✅' : '❌';
    const line = `${icon} CI budget guard (${result.mode}): ${result.detail}`;
    if (result.ok) {
      console.log(line);
      process.exit(0);
    }
    console.error(line);
    process.exit(1);
  } catch (error) {
    console.error(
      `❌ CI budget guard (fail-closed): ${error instanceof Error ? error.message : String(error)}`
    );
    process.exit(1);
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
