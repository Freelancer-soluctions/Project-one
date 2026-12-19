#!/usr/bin/env node

// ============================================================================
// digest-rescan.mjs — helpers del rescan diario de digests desplegados
// (Stage 11, change `ci-stage11-digest-rescan-daily`).
// ============================================================================
// Bloqueante (mismo posture que el gate Trivy de build.yml). Valida que:
//   - las image refs que se re-escanean estén fijadas por digest
//     (`repo@sha256:<64 hex>`), nunca por tag;
//   - la cadencia del workflow diario consume ~5 min/día ≈ 150 min/mes y cabe
//     en el presupuesto (2.000 min/mes), con una entrada lista para
//     `ci-budget-cross-stage`.
//
// Uso:
//   node scripts/ci/digest-rescan.mjs --check-ref <repo@sha256:...>
//   node scripts/ci/digest-rescan.mjs --budget [--workflow path]
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  extractCron,
  parseCronRunsPerDay,
} from './synthetic-monitoring-probe.mjs';

export const RESCAN_MINUTES_PER_RUN = 5;
export const RESCAN_DAYS_PER_MONTH = 30;
export const CROSS_STAGE_MONTHLY_BUDGET_MINUTES = 2000;
export const RESCAN_JOB_NAME = 'trivy-digest-daily';
export const DIGEST_REF_PATTERN = /^[^\s@]+@sha256:[0-9a-f]{64}$/;

/**
 * Exige una image ref fijada por digest. Rechaza tags y digests inválidos.
 *
 * @param {unknown} ref
 * @returns {string}
 */
export function assertDigestRef(ref) {
  const value = String(ref ?? '').trim();
  if (!DIGEST_REF_PATTERN.test(value)) {
    throw new Error(
      `image ref no fijada por digest (repo@sha256:<64 hex>): "${value}"`
    );
  }
  return value;
}

/**
 * Normaliza una lista de image refs (array o string separado por comas o
 * saltos de línea), valida cada una y elimina duplicados.
 *
 * @param {unknown} refs
 * @returns {string[]}
 */
export function normalizeImageRefs(refs) {
  const list = Array.isArray(refs) ? refs : String(refs ?? '').split(/[\s,]+/);
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed) continue;
    const valid = assertDigestRef(trimmed);
    if (!seen.has(valid)) {
      seen.add(valid);
      out.push(valid);
    }
  }
  if (out.length === 0) {
    throw new Error('no hay image refs para re-escanear');
  }
  return out;
}

/**
 * Calcula el consumo del rescan diario a partir del workflow.
 *
 * @param {object} input
 * @param {string} input.workflowText
 * @param {number} [input.minutesPerRun]
 * @param {number} [input.daysPerMonth]
 * @param {number} [input.monthlyBudgetMinutes]
 * @returns {{cron: string, runsPerDay: number, minutesPerDay: number, minutesPerMonth: number, monthlyBudgetMinutes: number, withinBudget: boolean}}
 */
export function computeRescanBudget({
  workflowText,
  minutesPerRun = RESCAN_MINUTES_PER_RUN,
  daysPerMonth = RESCAN_DAYS_PER_MONTH,
  monthlyBudgetMinutes = CROSS_STAGE_MONTHLY_BUDGET_MINUTES,
}) {
  const cron = extractCron(workflowText);
  if (!cron) throw new Error('cron no declarado en el workflow');
  const runsPerDay = parseCronRunsPerDay(cron);
  const minutesPerDay = runsPerDay * minutesPerRun;
  const minutesPerMonth = minutesPerDay * daysPerMonth;
  return {
    cron,
    runsPerDay,
    minutesPerDay,
    minutesPerMonth,
    monthlyBudgetMinutes,
    withinBudget: minutesPerMonth <= monthlyBudgetMinutes,
  };
}

/**
 * Entrada de presupuesto para el guard cross-stage (`ci-budget-cross-stage`).
 *
 * @param {object} [overrides]
 * @returns {{job: string, cron: string, runsPerDay: number, minutesPerRun: number, minutesPerDay: number, minutesPerMonth: number}}
 */
export function budgetEntry(overrides = {}) {
  const cron = overrides.cron || '0 3 * * *';
  const runsPerDay = parseCronRunsPerDay(cron);
  const minutesPerRun = overrides.minutesPerRun ?? RESCAN_MINUTES_PER_RUN;
  const minutesPerDay = runsPerDay * minutesPerRun;
  return {
    job: RESCAN_JOB_NAME,
    cron,
    runsPerDay,
    minutesPerRun,
    minutesPerDay,
    minutesPerMonth: minutesPerDay * RESCAN_DAYS_PER_MONTH,
  };
}

export function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      args[token.slice(2)] = value;
      i += 1;
    } else {
      args[token.slice(2)] = 'true';
    }
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args['check-ref'] !== undefined) {
    const ref = assertDigestRef(args['check-ref']);
    console.log(ref);
    process.exit(0);
  }

  if (args.budget !== undefined) {
    const workflowPath =
      args.workflow || '.github/workflows/trivy-digest-daily.yml';
    const workflowText = fs.existsSync(workflowPath)
      ? fs.readFileSync(workflowPath, 'utf8')
      : '';
    const budget = computeRescanBudget({ workflowText });
    console.log(
      JSON.stringify({ ...budget, entry: budgetEntry({ cron: budget.cron }) })
    );
    if (!budget.withinBudget) process.exit(1);
    process.exit(0);
  }

  console.error(
    'Uso: node scripts/ci/digest-rescan.mjs --check-ref <ref> | --budget [--workflow path]'
  );
  process.exit(1);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
