#!/usr/bin/env node

// ============================================================================
// stress-verdict.mjs — evidencia de supervivencia del stress test de Stage 8
// (change `ci-stage8-stress-breakpoint`).
// ============================================================================
// Advisory por diseño (SIN GATE): capacity/breakpoint discovery no tiene
// pass/fail estable; un fallo de supervivencia se registra como evidencia
// informativa y NUNCA bloquea (exit 0 siempre salvo error de uso = 2).
//
// - Stress: carga > promedio durante 5–60 min (fases `base` -> `stress` ->
//   `recovery` en `stress-summary.json`).
// - Criterio informativo:
//     survived  = la fase stress tuvo requests, error rate <=
//                 `--survival-error-rate` (default 0.10), sin
//                 `dropped_iterations` y duración válida 300–3600 s.
//     recovered = p95 y error rate de `recovery` vuelven a la banda de `base`
//                 ±`--recovery-band-pct`% (default 25).
// - Estado: `SURVIVED` | `NOT_RECOVERED` | `DEGRADED` | `INVALID_RUN` |
//   `NO_DATA`. Todos son informativos (`advisory: true`, `gate: 'none'`).
// - Emite `stress-verdict.json` y, con `--run-record`, `perf-run-record.json`
//   (tipo `stress`, hashes SHA-256) para Stage 9.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRunRecord } from './soak-verdict.mjs';
import { computeBand, withinBand } from './spike-verdict.mjs';

export const STRESS_PHASES = ['base', 'stress', 'recovery'];
export const STRESS_MIN_DURATION_SECONDS = 5 * 60;
export const STRESS_MAX_DURATION_SECONDS = 60 * 60;
export const DEFAULT_SURVIVAL_ERROR_RATE = 0.1;
export const DEFAULT_RECOVERY_BAND_PCT = 25;

function num(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function validNonNegative(candidate, fallback) {
  const value = num(candidate);
  return value !== null && value >= 0 ? value : fallback;
}

function phaseFromSummary(phases, name) {
  const phase = phases?.[name];
  if (!phase || typeof phase !== 'object') return null;
  const p95Ms = num(phase.p95Ms);
  const errorRate = num(phase.errorRate);
  if (p95Ms === null || errorRate === null) return null;
  return { p95Ms, errorRate, requests: num(phase.requests) };
}

function evaluateBand(baseline, recovery, bandPct) {
  const band = computeBand(baseline, bandPct);
  if (!band) return null;
  const driftPct =
    baseline > 0
      ? Number((((recovery - baseline) / baseline) * 100).toFixed(2))
      : null;
  return {
    baseline,
    recovery,
    driftPct,
    band,
    within: withinBand(recovery, band),
  };
}

/**
 * Evalúa la supervivencia del stress. Siempre advisory (sin gate).
 *
 * @param {object} input
 * @param {object} input.summary stress-summary.json
 * @param {number} [input.survivalErrorRate]
 * @param {number} [input.recoveryBandPct]
 */
export function evaluateStress({
  summary,
  survivalErrorRate,
  recoveryBandPct,
} = {}) {
  const maxErrorRate = validNonNegative(
    survivalErrorRate,
    DEFAULT_SURVIVAL_ERROR_RATE
  );
  const bandPct = validNonNegative(recoveryBandPct, DEFAULT_RECOVERY_BAND_PCT);
  const baseReport = {
    advisory: true,
    gate: 'none',
    blocking: false,
    status: 'NO_DATA',
    issues: [],
    survivalErrorRate: maxErrorRate,
    recoveryBandPct: bandPct,
    durationSeconds: null,
    durationValid: false,
    scenario: null,
    phases: null,
    survival: {
      survived: false,
      recovered: false,
      droppedIterations: null,
      p95: null,
      error: null,
    },
  };

  if (
    !summary ||
    typeof summary !== 'object' ||
    summary.kind !== 'stage8-stress-summary' ||
    !summary.phases ||
    typeof summary.phases !== 'object'
  ) {
    return {
      ...baseReport,
      issues: [
        'stress-summary.json ausente o inválido (evidencia informativa; sin gate)',
      ],
    };
  }

  const issues = [];
  const scenario = summary.scenario ?? {};
  const durationSeconds = num(scenario.durationSeconds);
  const averageRate = num(scenario.averageRate);
  const stressRate = num(scenario.stressRate);
  const durationValid =
    durationSeconds !== null &&
    durationSeconds >= STRESS_MIN_DURATION_SECONDS &&
    durationSeconds <= STRESS_MAX_DURATION_SECONDS;
  if (!durationValid) {
    issues.push(
      `duración del stress ${durationSeconds ?? 'desconocida'}s fuera de 5-60 min (300-3600 s)`
    );
  }
  const rateAboveAverage =
    averageRate === null || stressRate === null || stressRate > averageRate;
  if (!rateAboveAverage) {
    issues.push(
      `STRESS_RATE ${stressRate} no supera la carga promedio ${averageRate} (carga > promedio)`
    );
  }

  const phases = {};
  for (const name of STRESS_PHASES) {
    phases[name] = phaseFromSummary(summary.phases, name);
  }
  const base = phases.base;
  const stress = phases.stress;
  const recovery = phases.recovery;
  if (!stress)
    issues.push('fase stress sin métricas p95/error en stress-summary.json');
  if (!base)
    issues.push('fase base sin métricas p95/error en stress-summary.json');
  if (!recovery)
    issues.push('fase recovery sin métricas p95/error en stress-summary.json');

  const droppedIterations = num(
    summary.metrics?.dropped_iterations?.values?.count
  );
  if (droppedIterations !== null && droppedIterations > 0) {
    issues.push(
      `dropped_iterations=${droppedIterations}: la carga de stress no se sostuvo`
    );
  }

  const survived = Boolean(
    stress &&
    stress.requests !== null &&
    stress.requests > 0 &&
    stress.errorRate <= maxErrorRate &&
    (droppedIterations ?? 0) === 0 &&
    durationValid &&
    rateAboveAverage
  );

  const p95 =
    base && recovery ? evaluateBand(base.p95Ms, recovery.p95Ms, bandPct) : null;
  const error =
    base && recovery
      ? evaluateBand(base.errorRate, recovery.errorRate, bandPct)
      : null;
  if (p95 && !p95.within) {
    issues.push(
      `p95 de recuperación ${recovery.p95Ms} ms fuera de la banda base ±${bandPct}% [${p95.band.min}, ${p95.band.max}] (base ${base.p95Ms} ms)`
    );
  }
  if (error && !error.within) {
    issues.push(
      `error rate de recuperación ${recovery.errorRate} fuera de la banda base ±${bandPct}% [${error.band.min}, ${error.band.max}] (base ${base.errorRate})`
    );
  }
  const recovered = Boolean(p95 && error && p95.within && error.within);

  let status;
  if (!durationValid || !rateAboveAverage) status = 'INVALID_RUN';
  else if (!survived) status = 'DEGRADED';
  else if (!recovered) status = 'NOT_RECOVERED';
  else status = 'SURVIVED';

  return {
    advisory: true,
    gate: 'none',
    blocking: false,
    status,
    issues,
    survivalErrorRate: maxErrorRate,
    recoveryBandPct: bandPct,
    durationSeconds,
    durationValid,
    scenario: {
      averageRate,
      stressRate,
      baseSeconds: num(scenario.baseSeconds),
      stressSeconds: durationSeconds,
      recoverySeconds: num(scenario.recoverySeconds),
    },
    phases,
    survival: {
      survived,
      recovered,
      droppedIterations,
      p95,
      error,
    },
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
  if (args['survival-error-rate'] !== undefined) {
    options.survivalErrorRate = Number(args['survival-error-rate']);
  }
  if (args['recovery-band-pct'] !== undefined) {
    options.recoveryBandPct = Number(args['recovery-band-pct']);
  }
  const result = evaluateStress({ summary, ...options });
  const report = {
    version: 1,
    kind: 'stage8-stress-verdict',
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
      type: 'stress',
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
        stressSurvival: report.survival,
      },
    });
    const recordPath = path.resolve(args['run-record']);
    fs.mkdirSync(path.dirname(recordPath), { recursive: true });
    fs.writeFileSync(recordPath, `${JSON.stringify(runRecord, null, 2)}\n`);
  }

  console.log(`Stress (advisory, sin gate): ${report.status}`);
  for (const issue of report.issues) console.error(`  ⚠ ${issue}`);
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
