#!/usr/bin/env node

// ============================================================================
// synthetic-monitoring-probe.mjs — validación de scaffolding de synthetic
// monitoring en Stage 7 (change `ci-stage7-synthetic-monitoring`).
// ============================================================================
// Bloqueante desde día 1 (activación productiva en Stage 11). Valida:
//   - el workflow `.github/workflows/synthetic-monitoring.yml` existe;
//   - declara cron con frecuencia que cabe en el presupuesto (6h ≈ 600 min/mes;
//     cada hora ≈ 3.600 min/mes > 2.000 min → falla);
//   - gate `if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'`;
//   - reutiliza `--grep @smoke` (sin duplicar tests) e instala navegadores;
//   - sube artefacto con `if: failure()`;
//   - existen tests `@smoke` que consumen los fixtures aislados.
//
// Uso: node scripts/ci/synthetic-monitoring-probe.mjs [--workflow path] [--tests-dir path]
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_MINUTES_PER_RUN = 5;
export const DEFAULT_MONTHLY_BUDGET_MINUTES = 2000;
export const DAYS_PER_MONTH = 30;

/**
 * Cuenta cuántas horas del día dispara un campo de hora cron.
 *
 * @param {string} field
 * @returns {number}
 */
export function parseHourOccurrences(field) {
  const hours = new Set();
  for (const part of String(field).split(',')) {
    const [rangeRaw, stepRaw] = part.split('/');
    const step = stepRaw === undefined ? 1 : Number(stepRaw);
    if (!Number.isInteger(step) || step <= 0) {
      throw new Error(`paso de cron inválido: ${field}`);
    }
    let start;
    let end;
    if (rangeRaw === '*') {
      start = 0;
      end = 23;
    } else if (rangeRaw.includes('-')) {
      const [a, b] = rangeRaw.split('-').map(Number);
      start = a;
      end = b;
    } else {
      start = Number(rangeRaw);
      end = start;
    }
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end > 23 ||
      start > end
    ) {
      throw new Error(`rango de hora cron inválido: ${field}`);
    }
    for (let hour = start; hour <= end; hour += step) hours.add(hour);
  }
  if (hours.size === 0) throw new Error(`campo de hora cron vacío: ${field}`);
  return hours.size;
}

/**
 * Disparos por día de una expresión cron de 5 campos.
 *
 * @param {string} cron
 * @returns {number}
 */
export function parseCronRunsPerDay(cron) {
  const fields = String(cron || '')
    .trim()
    .split(/\s+/);
  if (fields.length !== 5) throw new Error(`cron inválido: ${cron}`);
  const [minuteField, hourField] = fields;
  let minuteFactor = 1;
  if (minuteField === '*') minuteFactor = 60;
  else if (minuteField.startsWith('*/')) {
    const step = Number(minuteField.slice(2));
    if (!Number.isInteger(step) || step <= 0) {
      throw new Error(`minuto cron inválido: ${minuteField}`);
    }
    minuteFactor = Math.floor(60 / step);
  } else if (minuteField.includes(',')) {
    minuteFactor = minuteField.split(',').length;
  } else if (!Number.isInteger(Number(minuteField))) {
    throw new Error(`minuto cron inválido: ${minuteField}`);
  }
  return parseHourOccurrences(hourField) * minuteFactor;
}

/**
 * Extrae la primera expresión cron (comentada o activa) del workflow.
 *
 * @param {string} workflowText
 * @returns {string|null}
 */
export function extractCron(workflowText) {
  if (typeof workflowText !== 'string') return null;
  const quoted = workflowText.match(/^\s*#?\s*-\s*cron:\s*['"]([^'"]+)['"]/m);
  if (quoted) return quoted[1];
  const bare = workflowText.match(/^\s*#?\s*-\s*cron:\s*([^\s#'"]+)/m);
  return bare ? bare[1] : null;
}

/**
 * Evalúa el workflow y los tests @smoke.
 *
 * @param {object} input
 * @param {string} input.workflowText
 * @param {string[]} [input.smokeFiles] contenidos de specs con `@smoke`
 * @param {number} [input.monthlyBudgetMinutes]
 * @param {number} [input.minutesPerRun]
 * @returns {{ok: boolean, errors: string[], frequency: object|null}}
 */
export function evaluateSyntheticMonitoring({
  workflowText,
  smokeFiles = [],
  monthlyBudgetMinutes = DEFAULT_MONTHLY_BUDGET_MINUTES,
  minutesPerRun = DEFAULT_MINUTES_PER_RUN,
}) {
  const errors = [];
  let frequency = null;

  if (!workflowText || !String(workflowText).trim()) {
    errors.push('workflow synthetic-monitoring.yml ausente');
  } else {
    const cron = extractCron(workflowText);
    if (!cron) {
      errors.push('cron no declarado en synthetic-monitoring.yml');
    } else {
      try {
        const runsPerDay = parseCronRunsPerDay(cron);
        const monthlyMinutes = runsPerDay * DAYS_PER_MONTH * minutesPerRun;
        frequency = { cron, runsPerDay, monthlyMinutes };
        if (monthlyMinutes > monthlyBudgetMinutes) {
          errors.push(
            `frecuencia ${cron} excede el presupuesto: ${monthlyMinutes} min/mes > ${monthlyBudgetMinutes} min/mes (cada hora no es viable)`
          );
        }
      } catch (error) {
        errors.push(
          `cron inválido (${error instanceof Error ? error.message : String(error)})`
        );
      }
    }

    if (
      !/if:\s*vars\.SYNTHETIC_MONITORING_ENABLED\s*==\s*'true'/.test(
        workflowText
      )
    ) {
      errors.push(
        "gate ausente: falta `if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'`"
      );
    }
    if (!workflowText.includes('--grep @smoke')) {
      errors.push('el workflow no reutiliza `--grep @smoke`');
    }
    if (!/playwright install --with-deps/.test(workflowText)) {
      errors.push('falta el paso de instalación de navegadores de Playwright');
    }
    if (!/if:\s*failure\(\)/.test(workflowText)) {
      errors.push('falta el upload de artefacto con `if: failure()`');
    }
  }

  const effectiveSmokeFiles = smokeFiles.filter(
    (content) => typeof content === 'string' && content.includes('@smoke')
  );
  if (effectiveSmokeFiles.length === 0) {
    errors.push('no existen tests @smoke para reutilizar');
  }
  const withoutFixtures = effectiveSmokeFiles.filter(
    (content) => !content.includes('fixtures/test-data')
  );
  if (withoutFixtures.length > 0) {
    errors.push(
      `${withoutFixtures.length} spec(s) @smoke no consumen los fixtures aislados (fixtures/test-data)`
    );
  }

  return { ok: errors.length === 0, errors, frequency };
}

/**
 * Localiza el contenido de los specs Playwright en un directorio.
 *
 * @param {string} testsDir
 * @returns {string[]}
 */
export function collectSpecFiles(testsDir) {
  if (!fs.existsSync(testsDir)) return [];
  const entries = fs.readdirSync(testsDir, {
    recursive: true,
    withFileTypes: true,
  });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.spec.js'))
    .map((entry) =>
      fs.readFileSync(path.join(entry.parentPath, entry.name), 'utf8')
    );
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
  const workflowPath =
    args.workflow || '.github/workflows/synthetic-monitoring.yml';
  const testsDir = args['tests-dir'] || 'e2e/tests';

  const workflowText = fs.existsSync(workflowPath)
    ? fs.readFileSync(workflowPath, 'utf8')
    : '';
  const smokeFiles = collectSpecFiles(testsDir);
  const result = evaluateSyntheticMonitoring({ workflowText, smokeFiles });

  if (!result.ok) {
    console.error('❌ Synthetic monitoring probe (fail-closed):');
    for (const error of result.errors) console.error(`   ${error}`);
    process.exit(1);
  }
  console.log(
    `✅ Synthetic monitoring probe OK: cron ${result.frequency.cron} -> ${result.frequency.runsPerDay} runs/día, ~${result.frequency.monthlyMinutes} min/mes`
  );
  process.exit(0);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
