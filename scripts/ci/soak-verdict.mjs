#!/usr/bin/env node

// ============================================================================
// soak-verdict.mjs — gate de memoria (working set) tras calentamiento y
// derivas p95/error del soak de Stage 8 (change `ci-stage8-soak-schedule`).
// ============================================================================
// - Duración máx. 6 h por job (21600 s); si se excede → FAIL.
// - Memoria: ignora el calentamiento (`--warmup-seconds`, default 600 s);
//   compara la mediana de la primera ventana post-calentamiento con la de la
//   última ventana (`--window-seconds`, default 600 s). Deriva % > umbral
//   (`--memory-drift-pct`, default 20) → FAIL.
// - p95: deriva post-calentamiento con muestras de observaciones si existen;
//   si no, summary vs baseline.json; si no, summary vs threshold `--p95-ms`.
// - Error: summary vs baseline o threshold `--error-rate`.
// - Emite `soak-verdict.json` (PASS | FAIL) y, opcionalmente,
//   `perf-run-record.json` (tipo soak, línea de versión, fecha, hashes SHA-256)
//   para Stage 9 (soak reciente misma línea de versión).
// - Exit 1 en FAIL (bloqueante), 0 en PASS.
// ============================================================================

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SOAK_MAX_DURATION_SECONDS = 6 * 60 * 60;
export const DEFAULT_WARMUP_SECONDS = 600;
export const DEFAULT_WINDOW_SECONDS = 600;
export const DEFAULT_MEMORY_DRIFT_PCT = 20;
export const DEFAULT_P95_DRIFT_PCT = 20;
export const DEFAULT_ERROR_DRIFT_ABS = 0.01;

function num(value, fallback = null) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function median(values) {
  const clean = values.filter(
    (value) => typeof value === 'number' && Number.isFinite(value)
  );
  if (clean.length === 0) return null;
  const sorted = [...clean].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function windowMedians(samples, field, warmupEndMs, windowSeconds) {
  const post = samples.filter(
    (sample) =>
      !Number.isNaN(Date.parse(sample.at)) &&
      Date.parse(sample.at) >= warmupEndMs &&
      num(sample[field]) !== null
  );
  if (post.length === 0) return { baseline: null, final: null, count: 0 };
  const firstAt = Date.parse(post[0].at);
  const lastAt = Date.parse(post[post.length - 1].at);
  const windowMs = windowSeconds * 1000;
  const baselineWindow = post.filter(
    (sample) => Date.parse(sample.at) <= firstAt + windowMs
  );
  const finalWindow = post.filter(
    (sample) => Date.parse(sample.at) >= lastAt - windowMs
  );
  return {
    baseline: median(baselineWindow.map((sample) => sample[field])),
    final: median(finalWindow.map((sample) => sample[field])),
    count: post.length,
  };
}

/**
 * Evalúa el gate de soak.
 *
 * @param {object} input
 * @param {object} input.summary soak-summary.json
 * @param {object} input.observations soak-observations.json
 * @param {object|null} [input.baseline] baseline.json (load)
 * @param {object} [input.thresholds]
 */
export function evaluateSoak({
  summary,
  observations,
  baseline = null,
  thresholds = {},
} = {}) {
  const warmupSeconds = num(thresholds.warmupSeconds, DEFAULT_WARMUP_SECONDS);
  const windowSeconds = num(thresholds.windowSeconds, DEFAULT_WINDOW_SECONDS);
  const memoryDriftPct = num(
    thresholds.memoryDriftPct,
    DEFAULT_MEMORY_DRIFT_PCT
  );
  const p95DriftPct = num(thresholds.p95DriftPct, DEFAULT_P95_DRIFT_PCT);
  const errorDriftAbs = num(thresholds.errorDriftAbs, DEFAULT_ERROR_DRIFT_ABS);
  const errors = [];

  if (!summary || typeof summary !== 'object' || !summary.metrics) {
    return {
      status: 'FAIL',
      errors: ['soak-summary.json ausente o inválido (fail-closed)'],
      durationSeconds: null,
      memory: null,
      p95: null,
      error: null,
    };
  }

  const m = summary.metrics;
  const durationSeconds = num(summary.scenario?.durationSeconds);
  if (durationSeconds === null) {
    errors.push('durationSeconds ausente en soak-summary.json');
  } else if (durationSeconds > SOAK_MAX_DURATION_SECONDS) {
    errors.push(
      `duración ${durationSeconds}s excede 6h (${SOAK_MAX_DURATION_SECONDS}s): dividir o fallar`
    );
  }

  const samples = Array.isArray(observations?.samples)
    ? observations.samples
        .filter((sample) => sample && !Number.isNaN(Date.parse(sample.at)))
        .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    : [];
  let memory = null;
  let p95 = null;

  if (samples.length === 0) {
    errors.push('soak-observations.json ausente o sin muestras (fail-closed)');
  } else {
    const firstAt = Date.parse(samples[0].at);
    const warmupEndMs = firstAt + warmupSeconds * 1000;
    const memoryWindows = windowMedians(
      samples,
      'workingSetMiB',
      warmupEndMs,
      windowSeconds
    );
    if (memoryWindows.count < 2 || memoryWindows.baseline === null) {
      errors.push(
        'sin muestras post-calentamiento suficientes para el gate de memoria (mínimo 2)'
      );
      memory = {
        baselineMiB: memoryWindows.baseline,
        finalMiB: memoryWindows.final,
        driftPct: null,
        thresholdPct: memoryDriftPct,
        samples: memoryWindows.count,
      };
    } else {
      const driftPct =
        memoryWindows.baseline > 0
          ? ((memoryWindows.final - memoryWindows.baseline) /
              memoryWindows.baseline) *
            100
          : null;
      memory = {
        baselineMiB: Number(memoryWindows.baseline.toFixed(3)),
        finalMiB: Number(memoryWindows.final.toFixed(3)),
        driftPct: driftPct === null ? null : Number(driftPct.toFixed(2)),
        thresholdPct: memoryDriftPct,
        samples: memoryWindows.count,
      };
      if (driftPct === null) {
        errors.push('working set baseline inválido (<= 0)');
      } else if (driftPct > memoryDriftPct) {
        errors.push(
          `deriva de memoria working set ${memory.driftPct}% > ${memoryDriftPct}% tras calentamiento`
        );
      }
    }

    const p95Windows = windowMedians(
      samples,
      'p95Ms',
      warmupEndMs,
      windowSeconds
    );
    if (
      p95Windows.count >= 2 &&
      p95Windows.baseline !== null &&
      p95Windows.final !== null
    ) {
      const driftPct =
        p95Windows.baseline > 0
          ? ((p95Windows.final - p95Windows.baseline) / p95Windows.baseline) *
            100
          : null;
      p95 = {
        source: 'observations',
        baselineMs: Number(p95Windows.baseline.toFixed(2)),
        finalMs: Number(p95Windows.final.toFixed(2)),
        driftPct: driftPct === null ? null : Number(driftPct.toFixed(2)),
        thresholdPct: p95DriftPct,
      };
      if (driftPct === null) {
        errors.push('p95 baseline inválido (<= 0)');
      } else if (driftPct > p95DriftPct) {
        errors.push(`deriva p95 ${p95.driftPct}% > ${p95DriftPct}%`);
      }
    }
  }

  const summaryP95 = num(m.http_req_duration?.values?.['p(95)']);
  if (!p95) {
    const baselineP95 = num(baseline?.metrics?.p95Ms);
    if (baselineP95 !== null && baselineP95 > 0) {
      if (summaryP95 === null) {
        errors.push('p95 ausente en soak-summary.json');
      } else {
        const driftPct = ((summaryP95 - baselineP95) / baselineP95) * 100;
        p95 = {
          source: 'baseline',
          baselineMs: baselineP95,
          finalMs: summaryP95,
          driftPct: Number(driftPct.toFixed(2)),
          thresholdPct: p95DriftPct,
        };
        if (driftPct > p95DriftPct) {
          errors.push(`deriva p95 ${p95.driftPct}% > ${p95DriftPct}%`);
        }
      }
    } else if (num(thresholds.p95Ms) !== null) {
      if (summaryP95 === null) {
        errors.push('p95 ausente en soak-summary.json');
      } else {
        p95 = {
          source: 'threshold',
          baselineMs: null,
          finalMs: summaryP95,
          driftPct: null,
          thresholdPct: null,
          maxMs: thresholds.p95Ms,
        };
        if (summaryP95 > thresholds.p95Ms) {
          errors.push(`p95 ${summaryP95} ms > ${thresholds.p95Ms} ms`);
        }
      }
    } else {
      errors.push(
        'p95 sin muestras post-calentamiento, baseline ni threshold (fail-closed)'
      );
    }
  }

  const summaryErrorRate = num(m.http_req_failed?.values?.rate);
  const baselineErrorRate = num(baseline?.metrics?.httpReqFailedRate);
  let error = null;
  if (baselineErrorRate !== null) {
    if (summaryErrorRate === null) {
      errors.push('http_req_failed ausente en soak-summary.json');
    } else {
      const drift = Number((summaryErrorRate - baselineErrorRate).toFixed(4));
      error = {
        source: 'baseline',
        baselineRate: baselineErrorRate,
        finalRate: summaryErrorRate,
        driftAbs: drift,
        thresholdAbs: errorDriftAbs,
      };
      if (drift > errorDriftAbs) {
        errors.push(
          `deriva error rate +${drift} > ${errorDriftAbs} sobre baseline`
        );
      }
    }
  } else if (num(thresholds.errorRate) !== null) {
    if (summaryErrorRate === null) {
      errors.push('http_req_failed ausente en soak-summary.json');
    } else {
      error = {
        source: 'threshold',
        baselineRate: null,
        finalRate: summaryErrorRate,
        driftAbs: null,
        maxRate: thresholds.errorRate,
      };
      if (summaryErrorRate >= thresholds.errorRate) {
        errors.push(
          `error rate ${summaryErrorRate} >= ${thresholds.errorRate}`
        );
      }
    }
  } else {
    errors.push('error rate sin baseline ni threshold (fail-closed)');
  }

  const droppedIterations = num(m.dropped_iterations?.values?.count, 0);
  if (droppedIterations > 0) {
    errors.push(
      `dropped_iterations=${droppedIterations}: la tasa no se sostuvo (soak INVÁLIDO)`
    );
  }

  return {
    status: errors.length > 0 ? 'FAIL' : 'PASS',
    errors,
    durationSeconds,
    memory,
    p95,
    error,
    thresholds: {
      warmupSeconds,
      windowSeconds,
      memoryDriftPct,
      p95DriftPct,
      errorDriftAbs,
    },
  };
}

/** Línea de versión `major.minor` a partir de una versión semver. */
export function deriveVersionLine(version) {
  const match = /^(\d+)\.(\d+)/.exec(String(version ?? '').trim());
  return match ? `${match[1]}.${match[2]}` : 'unknown';
}

export function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(path.resolve(filePath)));
  return hash.digest('hex');
}

/**
 * Construye `perf-run-record.json` (uno por corrida; tipo soak) para Stage 9:
 * tipo, digest, commit, línea de versión, entorno, runner, fecha, veredicto,
 * SHA-256 de cada archivo y SHA-256 de baseline.json usado.
 */
export function buildRunRecord({
  type = 'soak',
  verdict,
  files = [],
  baselinePath = null,
  commit = 'unknown',
  digest = 'unknown',
  versionLine = 'unknown',
  environment = 'staging',
  runner = 'unknown',
  date = new Date().toISOString(),
  extra = {},
}) {
  const fileHashes = {};
  for (const file of files) {
    fileHashes[path.basename(file)] = sha256File(file);
  }
  return {
    version: 1,
    kind: 'perf-run-record',
    type,
    digest,
    commit,
    versionLine,
    environment,
    runner,
    date,
    verdict: verdict.status,
    verdictStatus: verdict.status,
    files: fileHashes,
    baselineSha256: baselinePath ? sha256File(baselinePath) : null,
    ...extra,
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

function readJson(file) {
  return JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
}

function runCli(argv) {
  const args = parseArgs(argv);
  if (!args.summary || !args.observations || !args.out) {
    console.error('✖ --summary, --observations y --out son obligatorios');
    return 2;
  }
  let summary = null;
  let observations = null;
  let baseline = null;
  try {
    summary = readJson(args.summary);
  } catch (error) {
    console.error(`✖ summary ilegible: ${error.message}`);
  }
  try {
    observations = readJson(args.observations);
  } catch (error) {
    console.error(`✖ observations ilegible: ${error.message}`);
  }
  if (args.baseline) {
    try {
      baseline = readJson(args.baseline);
    } catch (error) {
      console.error(`✖ baseline ilegible: ${error.message}`);
      baseline = null;
    }
  }

  const thresholds = {};
  if (args['warmup-seconds'] !== undefined)
    thresholds.warmupSeconds = Number(args['warmup-seconds']);
  if (args['window-seconds'] !== undefined)
    thresholds.windowSeconds = Number(args['window-seconds']);
  if (args['memory-drift-pct'] !== undefined)
    thresholds.memoryDriftPct = Number(args['memory-drift-pct']);
  if (args['p95-drift-pct'] !== undefined)
    thresholds.p95DriftPct = Number(args['p95-drift-pct']);
  if (args['error-drift-abs'] !== undefined)
    thresholds.errorDriftAbs = Number(args['error-drift-abs']);
  if (args['p95-ms'] !== undefined) thresholds.p95Ms = Number(args['p95-ms']);
  if (args['error-rate'] !== undefined)
    thresholds.errorRate = Number(args['error-rate']);

  const result = evaluateSoak({ summary, observations, baseline, thresholds });
  const report = {
    version: 1,
    kind: 'stage8-soak-verdict',
    generatedAt: new Date().toISOString(),
    ...result,
  };
  const outPath = path.resolve(args.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);

  if (args['run-record']) {
    const files = [
      path.resolve(args.summary),
      path.resolve(args.observations),
      outPath,
    ];
    if (args.baseline) files.push(path.resolve(args.baseline));
    if (args.files) {
      for (const extraFile of String(args.files).split(',')) {
        if (extraFile.trim()) files.push(path.resolve(extraFile.trim()));
      }
    }
    const versionLine =
      args['version-line'] || process.env.RUN_VERSION_LINE || 'unknown';
    const runRecord = buildRunRecord({
      verdict: report,
      files,
      baselinePath: args.baseline ? path.resolve(args.baseline) : null,
      commit: args.commit || process.env.RUN_COMMIT || 'unknown',
      digest: args.digest || process.env.RUN_DIGEST || 'unknown',
      versionLine,
      environment: args.environment || process.env.RUN_ENVIRONMENT || 'staging',
      runner: args.runner || process.env.RUN_RUNNER || 'unknown',
      date: args.date || process.env.RUN_DATE || new Date().toISOString(),
      extra: {
        soakVerdict: {
          status: report.status,
          memory: report.memory,
          p95: report.p95,
          error: report.error,
        },
      },
    });
    const recordPath = path.resolve(args['run-record']);
    fs.mkdirSync(path.dirname(recordPath), { recursive: true });
    fs.writeFileSync(recordPath, `${JSON.stringify(runRecord, null, 2)}\n`);
  }

  console.log(`Soak gate: ${report.status}`);
  if (report.memory) {
    console.log(
      `  memory working set: baseline=${report.memory.baselineMiB}MiB final=${report.memory.finalMiB}MiB drift=${report.memory.driftPct}% (max ${report.memory.thresholdPct}%)`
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
