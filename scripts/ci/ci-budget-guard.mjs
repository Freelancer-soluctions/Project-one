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
// ============================================================================

import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const PRIVATE_MONTHLY_BUDGET_USD = 12;
export const PRIVATE_PRICE_PER_MINUTE_USD = 0.006;
export const PRIVATE_MONTHLY_MINUTES = Math.floor(
  PRIVATE_MONTHLY_BUDGET_USD / PRIVATE_PRICE_PER_MINUTE_USD
);
export const DEFAULT_PLANNED_MINUTES = 35;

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
 * @returns {Promise<{ok: boolean, detail: string, visibility: string, usedMinutes: number, plannedMinutes: number}>}
 */
export async function runBudgetGuard({ env = process.env, fetchImpl = fetch }) {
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

  if (visibility === 'public') {
    const verdict = evaluateCiBudget({ visibility, plannedMinutes });
    return { ...verdict, visibility, usedMinutes: 0, plannedMinutes };
  }

  let usedMinutes;
  if (
    env.USAGE_MINUTES !== undefined &&
    env.USAGE_MINUTES !== '' &&
    Number.isFinite(Number(env.USAGE_MINUTES))
  ) {
    usedMinutes = Number(env.USAGE_MINUTES);
  } else {
    usedMinutes = await fetchMonthlyUsedMinutes({ fetchImpl, repo, token });
  }

  const verdict = evaluateCiBudget({
    visibility,
    usedMinutes,
    plannedMinutes,
  });
  return { ...verdict, visibility, usedMinutes, plannedMinutes };
}

async function main() {
  try {
    const result = await runBudgetGuard({ env: process.env });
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
