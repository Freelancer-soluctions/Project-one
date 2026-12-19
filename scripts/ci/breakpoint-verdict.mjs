#!/usr/bin/env node

// ============================================================================
// breakpoint-verdict.mjs — evidencia de capacidad (breakpoint) de Stage 8
// (change `ci-stage8-stress-breakpoint`).
// ============================================================================
// Advisory por diseño (SIN GATE): solo se ejecuta por `workflow_dispatch` y
// capacity/breakpoint discovery no tiene pass/fail estable. NUNCA bloquea
// (exit 0 siempre salvo error de uso = 2).
//
// - Lee `breakpoint-summary.json` (escalones con targetRate, p95, error y
//   requests).
// - Marca cada escalón como sostenible si tiene tráfico, p95 <=
//   `breakpoint-p95-ms` (default 500) y error rate < `breakpoint-error-rate`
//   (default 0.05).
// - Informa `capacityEstimate` (último escalón sostenible antes del primer
//   fallo) y `breakpoint` (primer escalón no sostenible), o `null` si no se
//   observó fallo.
// - Emite `breakpoint-verdict.json` y, con `--run-record`,
//   `perf-run-record.json` (tipo `breakpoint`, hashes SHA-256).
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRunRecord } from './soak-verdict.mjs';

export const DEFAULT_P95_MS = 500;
export const DEFAULT_ERROR_RATE = 0.05;

function num(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function validPositive(candidate, fallback) {
  const value = num(candidate);
  return value !== null && value > 0 ? value : fallback;
}

/**
 * Construye la evidencia de capacidad. Siempre advisory (sin gate).
 *
 * @param {object} input
 * @param {object} input.summary breakpoint-summary.json
 * @param {number} [input.p95Ms]
 * @param {number} [input.errorRate]
 */
export function evaluateBreakpoint({ summary, p95Ms, errorRate } = {}) {
  const thresholdP95 = validPositive(
    p95Ms,
    validPositive(summary?.scenario?.p95Ms, DEFAULT_P95_MS)
  );
  const thresholdError = validPositive(
    errorRate,
    validPositive(summary?.scenario?.errorRate, DEFAULT_ERROR_RATE)
  );
  const baseReport = {
    advisory: true,
    gate: 'none',
    blocking: false,
    status: 'NO_DATA',
    thresholds: { p95Ms: thresholdP95, errorRate: thresholdError },
    issues: [],
    droppedIterations: null,
    steps: [],
    capacityEstimate: null,
    breakpoint: null,
  };

  if (
    !summary ||
    typeof summary !== 'object' ||
    summary.kind !== 'stage8-breakpoint-summary' ||
    !Array.isArray(summary.steps)
  ) {
    return {
      ...baseReport,
      issues: [
        'breakpoint-summary.json ausente o inválido (evidencia informativa; sin gate)',
      ],
    };
  }

  const issues = [];
  const droppedIterations = num(
    summary.metrics?.dropped_iterations?.values?.count
  );
  if (droppedIterations !== null && droppedIterations > 0) {
    issues.push(
      `dropped_iterations=${droppedIterations}: la tasa ofrecida no se sostuvo (posible techo del generador o del sistema)`
    );
  }

  const steps = summary.steps
    .filter((step) => step && typeof step === 'object')
    .map((step, i) => {
      const index = num(step.index) ?? i;
      const ratePerSecond =
        num(step.targetRate) ?? num(step.ratePerSecond) ?? null;
      const stepP95 = num(step.p95Ms);
      const stepError = num(step.errorRate);
      const requests = num(step.requests);
      const hasMetrics = stepP95 !== null && stepError !== null;
      const reasons = [];
      let sustainable = hasMetrics;
      if (!hasMetrics) {
        reasons.push('sin datos');
      } else if (requests !== null && requests <= 0) {
        reasons.push('sin requests');
        sustainable = false;
      }
      if (hasMetrics) {
        if (stepP95 > thresholdP95) {
          reasons.push(`p95 ${stepP95} ms > ${thresholdP95} ms`);
          sustainable = false;
        }
        if (stepError >= thresholdError) {
          reasons.push(`error rate ${stepError} >= ${thresholdError}`);
          sustainable = false;
        }
      }
      return {
        index,
        ratePerSecond,
        p95Ms: stepP95,
        errorRate: stepError,
        requests,
        sustainable,
        reasons,
      };
    })
    .sort((a, b) => a.index - b.index);

  if (steps.length === 0) {
    return {
      ...baseReport,
      issues: ['breakpoint-summary.json sin pasos'],
      droppedIterations,
    };
  }

  const firstFailingIndex = steps.findIndex((step) => !step.sustainable);
  const breakpointStep =
    firstFailingIndex >= 0 ? steps[firstFailingIndex] : null;
  const sustainableBefore =
    firstFailingIndex === -1 ? steps : steps.slice(0, firstFailingIndex);
  const capacityStep =
    sustainableBefore.length > 0
      ? sustainableBefore[sustainableBefore.length - 1]
      : null;

  return {
    ...baseReport,
    status: 'INFORMATIVE',
    issues,
    droppedIterations,
    steps,
    capacityEstimate: capacityStep
      ? {
          index: capacityStep.index,
          ratePerSecond: capacityStep.ratePerSecond,
          p95Ms: capacityStep.p95Ms,
          errorRate: capacityStep.errorRate,
        }
      : null,
    breakpoint: breakpointStep
      ? {
          index: breakpointStep.index,
          ratePerSecond: breakpointStep.ratePerSecond,
          p95Ms: breakpointStep.p95Ms,
          errorRate: breakpointStep.errorRate,
          reasons: breakpointStep.reasons,
        }
      : null,
  };
}

function parseArgs(argv) {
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

function runCli(argv) {
  const args = parseArgs(argv);
  if (!args.summary || !args.out) {
    console.error('✖ --summary y --out son obligatorios');
    return 2;
  }
  let summary = null;
  try {
    summary = JSON.parse(fs.readFileSync(path.resolve(args.summary), 'utf8'));
  } catch (error) {
    console.error(`⚠ summary ilegible: ${error.message}`);
  }
  const options = {};
  if (args['p95-ms'] !== undefined) options.p95Ms = Number(args['p95-ms']);
  if (args['error-rate'] !== undefined) {
    options.errorRate = Number(args['error-rate']);
  }
  const result = evaluateBreakpoint({ summary, ...options });
  const report = {
    version: 1,
    kind: 'stage8-breakpoint-verdict',
    generatedAt: new Date().toISOString(),
    ...result,
  };
  const outPath = path.resolve(args.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);

  if (args['run-record']) {
    const files = [outPath];
    const summaryPath = path.resolve(args.summary);
    if (fs.existsSync(summaryPath)) files.push(summaryPath);
    const versionLine =
      args['version-line'] || process.env.RUN_VERSION_LINE || 'unknown';
    const runRecord = buildRunRecord({
      type: 'breakpoint',
      verdict: report,
      files,
      commit: args.commit || process.env.RUN_COMMIT || 'unknown',
      digest: args.digest || process.env.RUN_DIGEST || 'unknown',
      versionLine,
      environment: args.environment || process.env.RUN_ENVIRONMENT || 'staging',
      runner: args.runner || process.env.RUN_RUNNER || 'unknown',
      date: args.date || process.env.RUN_DATE || new Date().toISOString(),
      extra: {
        advisory: true,
        gate: 'none',
        blocking: false,
        capacityEstimate: report.capacityEstimate,
        breakpoint: report.breakpoint,
      },
    });
    const recordPath = path.resolve(args['run-record']);
    fs.mkdirSync(path.dirname(recordPath), { recursive: true });
    fs.writeFileSync(recordPath, `${JSON.stringify(runRecord, null, 2)}\n`);
  }

  console.log(`Breakpoint (advisory, sin gate): ${report.status}`);
  if (report.capacityEstimate) {
    console.log(
      `  capacidad estimada: step=${report.capacityEstimate.index} rate=${report.capacityEstimate.ratePerSecond}/s`
    );
  }
  if (report.breakpoint) {
    console.log(
      `  breakpoint: step=${report.breakpoint.index} rate=${report.breakpoint.ratePerSecond}/s (${report.breakpoint.reasons.join('; ')})`
    );
  }
  for (const issue of report.issues) console.error(`  ⚠ ${issue}`);
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
