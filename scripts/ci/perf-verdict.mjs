#!/usr/bin/env node

// ============================================================================
// perf-verdict.mjs — veredicto determinista de performance de Stage 8
// (change `ci-stage8-performance-verdict`).
// ============================================================================
// Post-proceso fuera de k6: los thresholds de k6 son expresiones estáticas y
// no comparan fases ni contra baseline.json (design D1/D2).
//
// Entradas:
//   --summary <summary.json>            load summary (obligatorio)
//   --thresholds <json|file>            umbrales p95Ms/errorRate
//   --baseline <baseline.json>          baseline versionado (fallback de
//                                       thresholds y hash en run record)
//   --spike-summary <file>              spike-summary.json (opcional)
//   --lighthouse-verdict <file>         lighthouse-verdict.json (opcional)
//   --autoscaling-verdict <file>        autoscaling-validation.json (opcional)
//   --mode auto|warn-only|blocking      default auto (warn-only ≤3 corridas)
//   --prior-runs <n>                    corridas exitosas previas (default 0)
//   --k6-cpu-pct <n>                    CPU del generador k6 (opcional)
//   --rate-limit-active true|false
//   --out <perf-verdict.json>           salida (obligatoria)
//   --run-record <perf-run-record.json> genera el run record de la corrida
//   --type <load|spike|soak|stress>     tipo en el run record (default load)
//   --digest/--commit/--version-line/--environment/--runner/--date
//   --files a,b                         archivos extra a hashear
//
// Salida:
//   - `perf-verdict.json` (kind `stage8-perf-verdict`) con secciones
//     `load`, `spike`, `unexpected429`, `lighthouse`, `autoscaling` →
//     PASS | FAIL | WARN-ONLY | N/A.
//   - `perf-run-record.json` opcional (kind `perf-run-record`): tipo, digest,
//     commit, línea de versión, entorno, runner, fecha, veredicto, SHA-256 de
//     cada archivo y del baseline.json usado, CPU del generador.
//   - Fail-closed: summary ausente/inválido o corrida abortada → FAIL (exit 1).
//   - Exit 0 PASS/WARN-ONLY; 1 FAIL bloqueante; 2 error de uso.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateLoadGate, WARN_ONLY_RUNS } from './load-gate-verdict.mjs';
import { evaluateSpike } from './spike-verdict.mjs';
import { buildRunRecord } from './soak-verdict.mjs';

export const PERF_VERDICT_KIND = 'stage8-perf-verdict';
export const SECTIONS = [
  'load',
  'spike',
  'unexpected429',
  'lighthouse',
  'autoscaling',
];
export const SECTION_STATUSES = ['PASS', 'FAIL', 'WARN-ONLY', 'N/A'];
export const DEFAULT_BASELINE_PATH = 'e2e/performance/baseline.json';
export { WARN_ONLY_RUNS };

const num = (value) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

function isActive(value) {
  return String(value) === 'true' || value === true;
}

function normalizeVerdictStatus(status) {
  if (status === 'PASS' || status === 'WARN-ONLY' || status === 'N/A')
    return status;
  return 'FAIL';
}

function evaluateSpikeSection(spikeSummary, warnOnlyMode) {
  if (!spikeSummary) {
    return {
      status: 'N/A',
      errors: [],
      bandPct: null,
      phases: null,
      p95: null,
      error: null,
    };
  }
  const spike = evaluateSpike({ summary: spikeSummary });
  const status =
    spike.status === 'FAIL' && warnOnlyMode ? 'WARN-ONLY' : spike.status;
  return {
    status,
    errors: spike.errors,
    bandPct: spike.bandPct,
    durationSeconds: spike.durationSeconds,
    phases: spike.phases,
    p95: spike.p95,
    error: spike.error,
    droppedIterations: spike.droppedIterations,
  };
}

function evaluateLighthouseSection(verdict, warnOnlyMode) {
  if (!verdict) {
    return { status: 'N/A', errors: [], medians: null, runs: null };
  }
  const base = normalizeVerdictStatus(verdict.status);
  const status = base === 'FAIL' && warnOnlyMode ? 'WARN-ONLY' : base;
  return {
    status,
    errors: Array.isArray(verdict.errors) ? verdict.errors : [],
    medians: verdict.medians ?? null,
    dispersion: verdict.dispersion ?? null,
    runs: verdict.runs ?? null,
  };
}

function evaluateAutoscalingSection(verdict, warnOnlyMode) {
  if (!verdict) {
    return { status: 'N/A', errors: [], nodeLevelNote: null };
  }
  const base = normalizeVerdictStatus(verdict.status);
  const status = base === 'FAIL' && warnOnlyMode ? 'WARN-ONLY' : base;
  return {
    status,
    errors: Array.isArray(verdict.errors) ? verdict.errors : [],
    parity: verdict.parity ?? null,
    nodeLevelNote: verdict.nodeLevelNote ?? null,
  };
}

/**
 * Evalúa el veredicto determinista de performance.
 *
 * @param {object} input
 * @param {object} input.summary summary.json del load test
 * @param {{p95Ms?: number, errorRate?: number}} [input.thresholds]
 * @param {object|null} [input.baseline] baseline.json versionado
 * @param {object|null} [input.spikeSummary] spike-summary.json
 * @param {object|null} [input.lighthouseVerdict] lighthouse-verdict.json
 * @param {object|null} [input.autoscalingVerdict] autoscaling-validation.json
 * @param {number} [input.priorRuns]
 * @param {'auto'|'warn-only'|'blocking'} [input.mode]
 * @param {number|null} [input.k6CpuPct]
 * @param {boolean|string} [input.rateLimitActive]
 */
export function evaluatePerfVerdict({
  summary,
  thresholds = {},
  baseline = null,
  spikeSummary = null,
  lighthouseVerdict = null,
  autoscalingVerdict = null,
  priorRuns = 0,
  mode = 'auto',
  k6CpuPct = null,
  rateLimitActive = false,
} = {}) {
  const summaryValid = Boolean(
    summary && typeof summary === 'object' && summary.metrics
  );
  const aborted = !summaryValid;

  const effectiveThresholds = {
    p95Ms:
      num(thresholds?.p95Ms) ??
      (num(baseline?.thresholds?.p95Ms) !== null
        ? baseline.thresholds.p95Ms
        : undefined),
    errorRate:
      num(thresholds?.errorRate) ??
      (num(baseline?.thresholds?.errorRate) !== null
        ? baseline.thresholds.errorRate
        : undefined),
  };

  const active = isActive(rateLimitActive);
  const effectiveMode =
    mode === 'blocking' || mode === 'warn-only' ? mode : 'auto';
  const warnOnlyMode =
    effectiveMode === 'warn-only' ||
    (effectiveMode === 'auto' && priorRuns < WARN_ONLY_RUNS);

  // § load (reusa el gate de load; INVALID → FAIL fail-closed en el veredicto)
  const loadEval = evaluateLoadGate({
    summary: summaryValid ? summary : null,
    thresholds: effectiveThresholds,
    priorRuns,
    k6CpuPct: num(k6CpuPct),
    rateLimitActive: active,
    mode: effectiveMode,
  });
  const loadStatus = loadEval.status === 'INVALID' ? 'FAIL' : loadEval.status;
  const load = {
    status: loadStatus,
    errors: [...loadEval.errors],
    metrics: loadEval.metrics,
    thresholds: loadEval.thresholds,
    warnOnly: loadEval.warnOnly,
    blocking: loadEval.blocking,
    successfulRuns: loadEval.successfulRuns,
    priorRuns: loadEval.priorRuns,
  };

  // § unexpected-429
  let unexpected429;
  if (aborted) {
    unexpected429 = {
      status: 'FAIL',
      errors: ['summary.json ausente: no se pueden verificar 429 inesperados'],
      active,
      http429: null,
      expected429: null,
      unexpected429: null,
      unexpected503: null,
    };
  } else {
    const metrics = loadEval.metrics;
    let status;
    const sectionErrors = [];
    if (active) {
      status = loadEval.rateLimit.status === 'FAIL' ? 'FAIL' : 'PASS';
      if (metrics.unexpected429 > 0)
        sectionErrors.push(
          `429 inesperados dentro del límite: ${metrics.unexpected429}`
        );
      if (metrics.unexpected503 > 0)
        sectionErrors.push(
          `503 inesperados bajo carga legítima: ${metrics.unexpected503}`
        );
    } else if (metrics.http429 > 0) {
      status = 'FAIL';
      sectionErrors.push(
        `429 inesperados: ${metrics.http429} (contador propio http_429)`
      );
    } else {
      status = 'PASS';
    }
    unexpected429 = {
      status,
      errors: sectionErrors,
      active,
      http429: metrics.http429,
      expected429: metrics.expected429,
      unexpected429: metrics.unexpected429,
      unexpected503: metrics.unexpected503,
    };
  }

  // § optional sections (spike ±10% post-run, Lighthouse*, autoscaling*)
  const spike = evaluateSpikeSection(spikeSummary, warnOnlyMode);
  const lighthouse = evaluateLighthouseSection(lighthouseVerdict, warnOnlyMode);
  const autoscaling = evaluateAutoscalingSection(
    autoscalingVerdict,
    warnOnlyMode
  );

  const sections = { load, spike, unexpected429, lighthouse, autoscaling };

  // Overall status: aborted → FAIL fail-closed; otherwise FAIL > WARN-ONLY > PASS.
  let status;
  let blocking = false;
  if (aborted) {
    status = 'FAIL';
    blocking = true;
  } else if (Object.values(sections).some((s) => s.status === 'FAIL')) {
    status = 'FAIL';
    blocking = true;
  } else if (Object.values(sections).some((s) => s.status === 'WARN-ONLY')) {
    status = 'WARN-ONLY';
  } else {
    status = 'PASS';
  }

  const errors = [];
  const seen = new Set();
  for (const section of Object.values(sections)) {
    if (section.status !== 'FAIL' && section.status !== 'WARN-ONLY') continue;
    for (const error of section.errors ?? []) {
      if (!seen.has(error)) {
        seen.add(error);
        errors.push(error);
      }
    }
  }

  const droppedIterations = aborted ? null : loadEval.metrics.droppedIterations;

  return {
    status,
    verdict: status,
    blocking,
    warnOnly:
      status === 'WARN-ONLY' ? true : warnOnlyMode && blocking === false,
    aborted,
    mode: effectiveMode,
    priorRuns,
    thresholds: loadEval.thresholds,
    baseline: baseline
      ? {
          used: true,
          kind: baseline.kind ?? null,
          status: baseline.status ?? null,
          generatedAt: baseline.generatedAt ?? null,
        }
      : { used: false },
    cpu: {
      k6CpuPct: num(k6CpuPct),
      droppedIterations,
    },
    sections,
    errors,
  };
}

/**
 * Construye `perf-run-record.json` para el veredicto (reusa `buildRunRecord`):
 * tipo, digest, commit, línea de versión, entorno, runner, fecha, veredicto,
 * SHA-256 de cada archivo y del baseline.json usado, y CPU del generador.
 */
export function buildPerfRunRecord({
  type = 'load',
  verdict,
  files = [],
  baselinePath = null,
  commit = 'unknown',
  digest = 'unknown',
  versionLine = 'unknown',
  environment = 'staging',
  runner = 'unknown',
  date = new Date().toISOString(),
  cpu = null,
  extra = {},
}) {
  return buildRunRecord({
    type,
    verdict,
    files,
    baselinePath,
    commit,
    digest,
    versionLine,
    environment,
    runner,
    date,
    extra: {
      cpu: {
        generatorCpuPct: num(cpu?.k6CpuPct),
        droppedIterations: num(cpu?.droppedIterations),
      },
      perfVerdict: {
        verdict: verdict.status,
        sections: Object.fromEntries(
          Object.entries(verdict.sections ?? {}).map(([name, section]) => [
            name,
            section.status,
          ])
        ),
      },
      ...extra,
    },
  });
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

function readJsonFile(file) {
  return JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
}

function optionalJson(file) {
  if (!file) return null;
  if (!fs.existsSync(path.resolve(file))) return null;
  try {
    return readJsonFile(file);
  } catch (error) {
    console.error(
      `⚠️ optionalJson: no se pudo parsear ${file}: ${error instanceof Error ? error.message : String(error)}`
    );
    return null;
  }
}

function runCli(argv) {
  const args = parseArgs(argv);
  if (!args.summary || !args.out) {
    console.error('✖ --summary y --out son obligatorios');
    return 2;
  }

  let summary = null;
  try {
    summary = readJsonFile(args.summary);
  } catch (error) {
    console.error(`✖ summary ilegible: ${error.message}`);
    summary = null;
  }

  let thresholds = {};
  let thresholdsPath = null;
  if (args.thresholds) {
    const raw = String(args.thresholds).trim();
    try {
      if (raw.startsWith('{')) {
        thresholds = JSON.parse(raw);
      } else {
        thresholdsPath = path.resolve(raw);
        thresholds = readJsonFile(raw);
      }
    } catch (error) {
      console.error(`✖ thresholds ilegible: ${error.message}`);
      thresholds = {};
    }
  }

  let baselinePath = null;
  let baseline = null;
  const candidateBaseline = args.baseline || DEFAULT_BASELINE_PATH;
  if (fs.existsSync(path.resolve(candidateBaseline))) {
    baselinePath = path.resolve(candidateBaseline);
    try {
      baseline = readJsonFile(candidateBaseline);
    } catch (error) {
      console.error(`✖ baseline ilegible: ${error.message}`);
      baseline = null;
      baselinePath = null;
    }
  }

  const spikeSummary = optionalJson(args['spike-summary']);
  const lighthouseVerdict = optionalJson(args['lighthouse-verdict']);
  const autoscalingVerdict = optionalJson(args['autoscaling-verdict']);

  const priorRuns =
    args['prior-runs'] !== undefined ? Number(args['prior-runs']) : 0;
  const k6CpuPct =
    args['k6-cpu-pct'] !== undefined && args['k6-cpu-pct'] !== ''
      ? Number(args['k6-cpu-pct'])
      : null;

  const evaluation = evaluatePerfVerdict({
    summary,
    thresholds,
    baseline,
    spikeSummary,
    lighthouseVerdict,
    autoscalingVerdict,
    priorRuns: Number.isFinite(priorRuns) ? priorRuns : 0,
    mode: args.mode || 'auto',
    k6CpuPct: Number.isFinite(k6CpuPct) ? k6CpuPct : null,
    rateLimitActive: args['rate-limit-active'] ?? false,
  });

  const report = {
    version: 1,
    kind: PERF_VERDICT_KIND,
    generatedAt: new Date().toISOString(),
    ...evaluation,
  };
  const outPath = path.resolve(args.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);

  if (args['run-record']) {
    const files = [outPath];
    for (const candidate of [
      args.summary,
      thresholdsPath,
      baselinePath,
      args['spike-summary'],
      args['lighthouse-verdict'],
      args['autoscaling-verdict'],
    ]) {
      if (candidate && fs.existsSync(path.resolve(candidate))) {
        files.push(path.resolve(candidate));
      }
    }
    if (args.files) {
      for (const extraFile of String(args.files).split(',')) {
        if (extraFile.trim() && fs.existsSync(path.resolve(extraFile.trim()))) {
          files.push(path.resolve(extraFile.trim()));
        }
      }
    }
    const record = buildPerfRunRecord({
      type: args.type || 'load',
      verdict: report,
      files,
      baselinePath,
      commit: args.commit || process.env.RUN_COMMIT || 'unknown',
      digest: args.digest || process.env.RUN_DIGEST || 'unknown',
      versionLine:
        args['version-line'] || process.env.RUN_VERSION_LINE || 'unknown',
      environment: args.environment || process.env.RUN_ENVIRONMENT || 'staging',
      runner: args.runner || process.env.RUN_RUNNER || 'unknown',
      date: args.date || process.env.RUN_DATE || new Date().toISOString(),
      cpu: report.cpu,
    });
    const recordPath = path.resolve(args['run-record']);
    fs.mkdirSync(path.dirname(recordPath), { recursive: true });
    fs.writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`);
  }

  console.log(
    `Perf verdict: ${report.status}${report.aborted ? ' (aborted/fail-closed)' : ''}${report.warnOnly ? ' (warn-only)' : ''}`
  );
  for (const [name, section] of Object.entries(report.sections)) {
    console.log(`  ${name}: ${section.status}`);
  }
  for (const error of report.errors) console.error(`  ✖ ${error}`);
  return report.blocking ? 1 : 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
