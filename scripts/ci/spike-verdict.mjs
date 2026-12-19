#!/usr/bin/env node

// ============================================================================
// spike-verdict.mjs — gate de recuperación del spike test de Stage 8
// (change `ci-stage8-spike-test-gate`).
// ============================================================================
// - Spike ~7 min: base -> ráfaga corta -> recuperación (escenarios k6
//   etiquetados por fase `base`/`burst`/`recovery` en `spike-summary.json`).
// - Criterio: p95 y error rate de `recovery` vuelven a la banda de `base`
//   ±`bandPct`% (default 10; heurística k6, calibrable con `--band-pct`).
//   Los thresholds de k6 son expresiones estáticas y no comparan fases: la
//   comparación se calcula post-run aquí (design
//   `ci-stage8-performance-verdict` D2).
// - Fail-closed: summary ausente/inválido, fases incompletas, duración
//   inválida (fases <= 0 o total > 900 s) o `dropped_iterations > 0` → FAIL.
// - Emite `spike-verdict.json` (PASS | FAIL). Exit 1 en FAIL, 0 en PASS.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SPIKE_PHASES = ['base', 'burst', 'recovery'];
export const DEFAULT_BAND_PCT = 10;
export const SPIKE_DEFAULT_TOTAL_SECONDS = 420;
export const SPIKE_MAX_DURATION_SECONDS = 900;

function num(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Banda relativa ±bandPct% alrededor de un valor base.
 * Base 0 → banda [0, 0] (cualquier incremento queda fuera).
 *
 * @param {number} baseline
 * @param {number} [bandPct]
 */
export function computeBand(baseline, bandPct = DEFAULT_BAND_PCT) {
  const base = num(baseline);
  const pct = num(bandPct);
  if (base === null || base < 0 || pct === null || pct < 0) return null;
  const fraction = pct / 100;
  return {
    baseline: base,
    bandPct: pct,
    min: Number((base * (1 - fraction)).toFixed(6)),
    max: Number((base * (1 + fraction)).toFixed(6)),
  };
}

/**
 * `true` si `value` está dentro de la banda [min, max] (con tolerancia
 * numérica mínima para redondeos de JSON).
 *
 * @param {number} value
 * @param {ReturnType<typeof computeBand>} band
 */
export function withinBand(value, band) {
  const v = num(value);
  if (!band || v === null) return false;
  const eps = 1e-9;
  return v >= band.min - eps && v <= band.max + eps;
}

function compareMetric(baseline, recovery, bandPct) {
  if (baseline === null || recovery === null) return null;
  const band = computeBand(baseline, bandPct);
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

function phaseFromSummary(phases, name) {
  const phase = phases?.[name];
  if (!phase || typeof phase !== 'object') return null;
  const p95Ms = num(phase.p95Ms);
  const errorRate = num(phase.errorRate);
  if (p95Ms === null || errorRate === null) return null;
  return { p95Ms, errorRate, requests: num(phase.requests) };
}

function resolveBandPct(cliBandPct, summaryBandPct) {
  for (const candidate of [cliBandPct, summaryBandPct]) {
    const value = num(candidate);
    if (value !== null && value >= 0) return value;
  }
  return DEFAULT_BAND_PCT;
}

/**
 * Evalúa el gate de recuperación del spike.
 *
 * @param {object} input
 * @param {object} input.summary spike-summary.json
 * @param {number} [input.bandPct] banda ±% (override de CLI); por defecto
 *   `summary.bandPct` o 10
 */
export function evaluateSpike({ summary, bandPct } = {}) {
  const effectiveBandPct = resolveBandPct(bandPct, summary?.bandPct);
  const errors = [];
  const failClosed = (message) => ({
    status: 'FAIL',
    errors: [message],
    bandPct: effectiveBandPct,
    durationSeconds: null,
    phases: null,
    p95: null,
    error: null,
    droppedIterations: null,
    rateLimit: null,
  });

  if (
    !summary ||
    typeof summary !== 'object' ||
    summary.kind !== 'stage8-spike-summary' ||
    !summary.phases ||
    typeof summary.phases !== 'object'
  ) {
    return failClosed('spike-summary.json ausente o inválido (fail-closed)');
  }

  const scenario = summary.scenario ?? {};
  const phaseSeconds = {
    base: num(scenario.baseSeconds),
    burst: num(scenario.burstSeconds),
    recovery: num(scenario.recoverySeconds),
  };
  const durationSeconds =
    phaseSeconds.base !== null &&
    phaseSeconds.burst !== null &&
    phaseSeconds.recovery !== null
      ? phaseSeconds.base + phaseSeconds.burst + phaseSeconds.recovery
      : null;
  if (
    durationSeconds === null ||
    phaseSeconds.base <= 0 ||
    phaseSeconds.burst <= 0 ||
    phaseSeconds.recovery <= 0
  ) {
    errors.push(
      'fases del spike inválidas o ausentes en spike-summary.json (base/burst/recovery > 0)'
    );
  } else if (durationSeconds > SPIKE_MAX_DURATION_SECONDS) {
    errors.push(
      `duración total del spike ${durationSeconds}s excede ${SPIKE_MAX_DURATION_SECONDS}s: acortar fases`
    );
  }

  const phases = {};
  for (const name of SPIKE_PHASES) {
    phases[name] = phaseFromSummary(summary.phases, name);
  }
  const base = phases.base;
  const recovery = phases.recovery;
  if (!base)
    errors.push(
      'fase base sin métricas p95/error en spike-summary.json (fail-closed)'
    );
  if (!phases.burst)
    errors.push(
      'fase burst sin métricas p95/error en spike-summary.json (fail-closed)'
    );
  if (!recovery)
    errors.push(
      'fase recovery sin métricas p95/error en spike-summary.json (fail-closed)'
    );

  const p95 =
    base && recovery
      ? compareMetric(base.p95Ms, recovery.p95Ms, effectiveBandPct)
      : null;
  const error =
    base && recovery
      ? compareMetric(base.errorRate, recovery.errorRate, effectiveBandPct)
      : null;

  if (p95 && !p95.within) {
    errors.push(
      `p95 de recuperación ${recovery.p95Ms} ms fuera de la banda base ±${effectiveBandPct}% [${p95.band.min}, ${p95.band.max}] (base ${base.p95Ms} ms)`
    );
  }
  if (error && !error.within) {
    errors.push(
      `error rate de recuperación ${recovery.errorRate} fuera de la banda base ±${effectiveBandPct}% [${error.band.min}, ${error.band.max}] (base ${base.errorRate})`
    );
  }

  const droppedIterations = num(
    summary.metrics?.dropped_iterations?.values?.count
  );
  if (droppedIterations !== null && droppedIterations > 0) {
    errors.push(
      `dropped_iterations=${droppedIterations}: la ráfaga no se sostuvo (spike INVÁLIDO)`
    );
  }

  // Rate-limit bajo carga legítima (condicional): solo bloquea con rate-limit
  // activo y contadores inesperados > 0. Sin rate-limit queda N/A.
  const rl = summary.rateLimit;
  const rlActive = rl?.active === true;
  const rlUnexpected429 = num(rl?.unexpected429);
  const rlUnexpected503 = num(rl?.unexpected503);
  const rlExpected429 = num(rl?.expected429);
  const rateLimit = rlActive
    ? {
        active: true,
        status:
          (rlUnexpected429 ?? 0) > 0 || (rlUnexpected503 ?? 0) > 0
            ? 'FAIL'
            : 'PASS',
        expected429: rlExpected429 ?? 0,
        unexpected429: rlUnexpected429 ?? 0,
        unexpected503: rlUnexpected503 ?? 0,
      }
    : {
        active: false,
        status: 'N/A',
        expected429: 0,
        unexpected429: 0,
        unexpected503: 0,
      };
  if (rlActive) {
    if ((rlUnexpected429 ?? 0) > 0) {
      errors.push(
        `429 inesperados bajo carga legítima en spike: ${rlUnexpected429} — FAIL`
      );
    }
    if ((rlUnexpected503 ?? 0) > 0) {
      errors.push(
        `503 inesperados bajo carga legítima en spike: ${rlUnexpected503} — FAIL`
      );
    }
  }

  return {
    status: errors.length > 0 ? 'FAIL' : 'PASS',
    errors,
    bandPct: effectiveBandPct,
    durationSeconds,
    phases,
    p95,
    error,
    droppedIterations,
    rateLimit,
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
    console.error(`✖ summary ilegible: ${error.message}`);
  }
  const bandPct =
    args['band-pct'] !== undefined ? Number(args['band-pct']) : undefined;
  const result = evaluateSpike({ summary, bandPct });
  const report = {
    version: 1,
    kind: 'stage8-spike-verdict',
    generatedAt: new Date().toISOString(),
    ...result,
  };
  const outPath = path.resolve(args.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);

  console.log(`Spike gate: ${report.status}`);
  if (report.p95) {
    console.log(
      `  p95: base=${report.p95.baseline}ms recovery=${report.p95.recovery}ms drift=${report.p95.driftPct}% banda=±${report.bandPct}% [${report.p95.band.min}, ${report.p95.band.max}]`
    );
  }
  for (const error of report.errors) console.error(`  ✖ ${error}`);
  return report.status === 'FAIL' ? 1 : 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
