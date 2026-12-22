#!/usr/bin/env node

// ============================================================================
// load-gate-verdict.mjs — veredicto del load test gate de Stage 8
// (change `ci-stage8-load-test-gate`).
// ============================================================================
// Lee el `summary.json` de k6 y produce:
//   - `load-verdict.json`: status PASS | FAIL | WARN-ONLY | INVALID
//   - `baseline.json`: métricas de la corrida para Stages 9, 10 y 11
//
// Reglas:
//   - dropped_iterations > 0 → status INVALID (la tasa no se sostuvo; no gatea).
//   - p95, error rate y 429 propio (`http_429`) se comparan contra thresholds.
//   - Ratchet warn-only: si hay < 3 corridas exitosas previas (o faltan
//     thresholds PRD/NFR), un fallo es WARN-ONLY y no bloquea.
//   - Con >= 3 corridas exitosas y thresholds completos, un fallo es FAIL
//     (exit 1, fail-closed).
//
// Uso:
//   node scripts/ci/load-gate-verdict.mjs \
//     --summary summary.json --out-verdict load-verdict.json \
//     --out-baseline baseline.json \
//     --p95-ms 500 --error-rate 0.05 --prior-runs 0
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const WARN_ONLY_RUNS = 3;
export const K6_CPU_LIMIT_PCT = 80;

/** Extrae métricas relevantes del summary JSON de k6. */
export function extractMetrics(summary) {
  const m = summary?.metrics ?? {};
  const num = (value, fallback = null) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return {
    p95Ms: num(m.http_req_duration?.values?.['p(95)']),
    httpReqFailedRate: num(m.http_req_failed?.values?.rate),
    droppedIterations: num(m.dropped_iterations?.values?.count, 0),
    http429: num(m.http_429?.values?.count, 0),
    expected429: num(m.rate_limit_expected_429?.values?.count, 0),
    unexpected429: num(m.rate_limit_unexpected_429?.values?.count, 0),
    unexpected503: num(m.rate_limit_unexpected_503?.values?.count, 0),
    requests: num(m.http_reqs?.values?.count),
    rate: num(m.http_reqs?.values?.rate),
  };
}

/**
 * Evalúa el gate.
 *
 * @param {object} input
 * @param {object} input.summary summary JSON de k6
 * @param {{p95Ms?: number, errorRate?: number}} [input.thresholds]
 * @param {number} [input.priorRuns] corridas exitosas previas
 * @param {number|null} [input.k6CpuPct] uso de CPU del generador k6 (<= 80%)
 * @param {boolean|string} [input.rateLimitActive] rate-limit activo en staging
 * @param {'auto'|'warn-only'|'blocking'} [input.mode]
 */
export function evaluateLoadGate({
  summary,
  thresholds = {},
  priorRuns = 0,
  k6CpuPct = null,
  rateLimitActive = false,
  mode = 'auto',
}) {
  const metrics = extractMetrics(summary);
  const errors = [];
  const active = String(rateLimitActive) === 'true' || rateLimitActive === true;

  if (!summary || typeof summary !== 'object' || !summary.metrics) {
    return {
      status: 'FAIL',
      warnOnly: false,
      blocking: true,
      metrics,
      errors: ['summary.json ausente o inválido'],
      priorRuns,
      successfulRuns: priorRuns,
    };
  }

  const hasThresholds =
    typeof thresholds.p95Ms === 'number' &&
    Number.isFinite(thresholds.p95Ms) &&
    typeof thresholds.errorRate === 'number' &&
    Number.isFinite(thresholds.errorRate);

  const warnOnly =
    mode === 'warn-only' ||
    (mode === 'auto' && (priorRuns < WARN_ONLY_RUNS || !hasThresholds));

  if (metrics.droppedIterations > 0) {
    return {
      status: 'INVALID',
      warnOnly,
      blocking: false,
      metrics,
      errors: [
        `dropped_iterations=${metrics.droppedIterations}: la tasa no se sostuvo (corrida INVÁLIDA, no gatea)`,
      ],
      priorRuns,
      successfulRuns: priorRuns,
    };
  }

  if (
    typeof k6CpuPct === 'number' &&
    Number.isFinite(k6CpuPct) &&
    k6CpuPct > K6_CPU_LIMIT_PCT
  ) {
    return {
      status: 'INVALID',
      warnOnly,
      blocking: false,
      metrics,
      k6CpuPct,
      errors: [
        `CPU k6 ${k6CpuPct}% > ${K6_CPU_LIMIT_PCT}%: corrida INVÁLIDA, no gatea`,
      ],
      priorRuns,
      successfulRuns: priorRuns,
    };
  }

  if (!hasThresholds) {
    errors.push(
      'thresholds PRD/NFR ausentes: el gate queda warn-only hasta definirlos'
    );
  }

  if (metrics.p95Ms === null) {
    errors.push('p95 ausente en summary.json');
  } else if (hasThresholds && metrics.p95Ms > thresholds.p95Ms) {
    errors.push(`p95 ${metrics.p95Ms} ms > ${thresholds.p95Ms} ms`);
  }

  if (metrics.httpReqFailedRate === null) {
    errors.push('http_req_failed ausente en summary.json');
  } else if (
    hasThresholds &&
    metrics.httpReqFailedRate >= thresholds.errorRate
  ) {
    errors.push(
      `error rate ${metrics.httpReqFailedRate} >= ${thresholds.errorRate}`
    );
  }

  if (metrics.http429 > 0 && !active) {
    errors.push(
      `429 inesperados: ${metrics.http429} (contador propio http_429)`
    );
  }
  if (metrics.unexpected429 > 0) {
    errors.push(
      `429 inesperados dentro del límite: ${metrics.unexpected429} (contador por identidad)`
    );
  }
  if (metrics.unexpected503 > 0) {
    errors.push(
      `503 inesperados bajo carga legítima: ${metrics.unexpected503} (contador por identidad)`
    );
  }

  const rateLimitStatus = !active
    ? 'N/A'
    : metrics.unexpected429 > 0 || metrics.unexpected503 > 0
      ? 'FAIL'
      : 'PASS';
  const rateLimit = {
    active,
    status: rateLimitStatus,
    expected429: metrics.expected429,
    unexpected429: metrics.unexpected429,
    unexpected503: metrics.unexpected503,
  };

  const passed = errors.length === 0;
  const status = passed ? 'PASS' : warnOnly ? 'WARN-ONLY' : 'FAIL';
  const successfulRuns = passed ? priorRuns + 1 : priorRuns;

  return {
    status,
    warnOnly,
    blocking: !passed && !warnOnly,
    metrics,
    errors,
    thresholds: hasThresholds
      ? { p95Ms: thresholds.p95Ms, errorRate: thresholds.errorRate }
      : null,
    rateLimit,
    priorRuns,
    successfulRuns,
  };
}

export function buildBaseline({ verdict, commit = '', generatedAt }) {
  return {
    version: 1,
    kind: 'stage8-performance-baseline',
    commit,
    generatedAt: generatedAt ?? new Date().toISOString(),
    status: verdict.status,
    successfulRuns: verdict.successfulRuns,
    metrics: verdict.metrics,
    thresholds: verdict.thresholds ?? null,
    rateLimit: verdict.rateLimit ?? null,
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
  if (!args.summary || !args['out-verdict']) {
    console.error('✖ --summary y --out-verdict son obligatorios');
    return 2;
  }

  let summary = null;
  try {
    summary = JSON.parse(fs.readFileSync(path.resolve(args.summary), 'utf8'));
  } catch (error) {
    summary = null;
    console.error(`✖ No se pudo leer summary: ${error.message}`);
  }

  const thresholds = {};
  if (args['p95-ms'] !== undefined && args['p95-ms'] !== '')
    thresholds.p95Ms = Number(args['p95-ms']);
  if (args['error-rate'] !== undefined && args['error-rate'] !== '')
    thresholds.errorRate = Number(args['error-rate']);

  const priorRuns =
    args['prior-runs'] !== undefined ? Number(args['prior-runs']) : 0;
  const k6CpuPct =
    args['k6-cpu-pct'] !== undefined && args['k6-cpu-pct'] !== ''
      ? Number(args['k6-cpu-pct'])
      : null;

  const rateLimitActive =
    String(
      args['rate-limit-active'] ?? process.env.RATE_LIMIT_LOAD_ACTIVE ?? 'false'
    ) === 'true';
  const verdict = evaluateLoadGate({
    summary,
    thresholds,
    priorRuns: Number.isFinite(priorRuns) ? priorRuns : 0,
    k6CpuPct: Number.isFinite(k6CpuPct) ? k6CpuPct : null,
    rateLimitActive,
    mode: args.mode || 'auto',
  });

  const report = {
    version: 1,
    kind: 'stage8-load-gate-verdict',
    generatedAt: new Date().toISOString(),
    ...verdict,
  };
  const verdictPath = path.resolve(args['out-verdict']);
  fs.mkdirSync(path.dirname(verdictPath), { recursive: true });
  fs.writeFileSync(verdictPath, `${JSON.stringify(report, null, 2)}\n`);

  if (args['out-baseline']) {
    const baseline = buildBaseline({
      verdict,
      commit: args.commit || process.env.GITHUB_SHA || '',
    });
    fs.mkdirSync(path.dirname(path.resolve(args['out-baseline'])), {
      recursive: true,
    });
    fs.writeFileSync(
      path.resolve(args['out-baseline']),
      `${JSON.stringify(baseline, null, 2)}\n`
    );
  }

  console.log(
    `Load gate: ${report.status}${report.warnOnly ? ' (warn-only)' : ''} · rate-limit=${report.rateLimit.status}`
  );
  for (const error of report.errors) console.log(`  - ${error}`);
  return report.blocking ? 1 : 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
