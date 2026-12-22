#!/usr/bin/env node

// ============================================================================
// lighthouse-verdict.mjs — veredicto del performance budget Lighthouse de
// Stage 8 (change `ci-stage8-performance-budget-lighthouse`).
// ============================================================================
// Lee los reportes JSON (LHR) que LHCI subió al filesystem y produce
// `lighthouse-verdict.json`:
//   - mediana de 3–5 runs por métrica (LCP, TBT, total-byte-weight);
//   - assert por métrica contra thresholds PRD/NFR;
//   - dispersión: spread relativo `(max - min) / mediana` por métrica. Si los
//     runs son estables (spread <= dispersionMax, default 0.10) la dispersión
//     está medida → el gate es blocking. Si no (o hay < 3 runs), es WARN-ONLY.
//   - sin score gate: solo se evalúan métricas, nunca el score de categorías.
//   - categoría accessibility desactivada en la config (la cubre axe en Stage 7).
//
// Uso:
//   node scripts/ci/lighthouse-verdict.mjs \
//     --runs-dir e2e/performance-reports/lighthouse \
//     --out e2e/performance-reports/lighthouse-verdict.json \
//     [--lcp-ms 2500] [--tbt-ms 1000] [--max-bytes 400000] \
//     [--dispersion-max 0.10] [--dispersion-measured true]
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_THRESHOLDS = {
  lcpMs: 2500,
  tbtMs: 1000,
  maxBytes: 400000,
};
export const DEFAULT_DISPERSION_MAX = 0.1;
export const MIN_RUNS = 3;
export const MAX_RUNS = 5;

const num = (value) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

/** Extrae LCP, TBT y peso total de un LHR de Lighthouse. */
export function extractLighthouseMetrics(lhr) {
  const audits = lhr?.audits ?? {};
  return {
    lcpMs: num(audits['largest-contentful-paint']?.numericValue),
    tbtMs: num(audits['total-blocking-time']?.numericValue),
    totalBytes: num(audits['total-byte-weight']?.numericValue),
  };
}

export function median(values) {
  const clean = values.filter(
    (v) => typeof v === 'number' && Number.isFinite(v)
  );
  if (clean.length === 0) return null;
  const sorted = [...clean].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function spread(values, med) {
  const clean = values.filter(
    (v) => typeof v === 'number' && Number.isFinite(v)
  );
  if (clean.length < 2 || !med) return null;
  return (Math.max(...clean) - Math.min(...clean)) / med;
}

/**
 * Evalúa el presupuesto Lighthouse.
 *
 * @param {object} input
 * @param {Array<{lcpMs:number,tbtMs:number,totalBytes:number}>} input.runs
 * @param {typeof DEFAULT_THRESHOLDS} [input.thresholds]
 * @param {number} [input.dispersionMax]
 * @param {boolean} [input.dispersionMeasured] override manual (dispersión ya medida)
 */
export function evaluateLighthouse({
  runs,
  thresholds = DEFAULT_THRESHOLDS,
  dispersionMax = DEFAULT_DISPERSION_MAX,
  dispersionMeasured = false,
}) {
  const errors = [];
  const list = Array.isArray(runs) ? runs : [];

  if (list.length === 0) {
    return {
      status: 'FAIL',
      warnOnly: false,
      blocking: true,
      medians: null,
      dispersion: null,
      dispersionMeasured: false,
      thresholds,
      errors: ['sin reportes Lighthouse (LHR) en runs-dir'],
    };
  }
  if (list.length < MIN_RUNS || list.length > MAX_RUNS) {
    errors.push(
      `se esperaban entre ${MIN_RUNS} y ${MAX_RUNS} runs para la mediana; hay ${list.length}`
    );
  }

  const lcp = list.map((r) => r.lcpMs);
  const tbt = list.map((r) => r.tbtMs);
  const bytes = list.map((r) => r.totalBytes);
  const medians = {
    lcpMs: median(lcp),
    tbtMs: median(tbt),
    totalBytes: median(bytes),
  };

  const dispersion = {
    lcp: spread(lcp, medians.lcpMs),
    tbt: spread(tbt, medians.tbtMs),
    totalBytes: spread(bytes, medians.totalBytes),
  };
  const hasAllSpreads =
    dispersion.lcp !== null &&
    dispersion.tbt !== null &&
    dispersion.totalBytes !== null;
  const stableByRuns =
    list.length >= MIN_RUNS &&
    list.length <= MAX_RUNS &&
    hasAllSpreads &&
    dispersion.lcp <= dispersionMax &&
    dispersion.tbt <= dispersionMax &&
    dispersion.totalBytes <= dispersionMax;
  const measured = dispersionMeasured === true || stableByRuns;

  if (medians.lcpMs === null) errors.push('LCP ausente en los reportes');
  else if (medians.lcpMs > thresholds.lcpMs)
    errors.push(`LCP mediana ${medians.lcpMs} ms > ${thresholds.lcpMs} ms`);
  if (medians.tbtMs === null) errors.push('TBT ausente en los reportes');
  else if (medians.tbtMs > thresholds.tbtMs)
    errors.push(`TBT mediana ${medians.tbtMs} ms > ${thresholds.tbtMs} ms`);
  if (medians.totalBytes === null)
    errors.push('total-byte-weight ausente en los reportes');
  else if (medians.totalBytes > thresholds.maxBytes)
    errors.push(
      `total-byte-weight mediana ${medians.totalBytes} B > ${thresholds.maxBytes} B`
    );

  const passed = errors.length === 0;
  const status = passed ? 'PASS' : measured ? 'FAIL' : 'WARN-ONLY';

  return {
    status,
    warnOnly: !passed && !measured,
    blocking: !passed && measured,
    medians,
    dispersion,
    dispersionMax,
    dispersionMeasured: measured,
    thresholds,
    runs: list.length,
    errors,
  };
}

/** Lee los LHR de un directorio de upload filesystem de LHCI. */
export function readRunsFromDir(dir) {
  const abs = path.resolve(dir);
  if (!fs.existsSync(abs)) return [];
  const manifestPath = path.join(abs, 'manifest.json');
  let files = [];
  if (fs.existsSync(manifestPath)) {
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const entries = Array.isArray(manifest)
        ? manifest
        : (manifest.entries ?? []);
      const lhrFiles = entries
        .map((entry) => entry?.jsonPath)
        .filter(Boolean)
        .map((jsonPath) => path.resolve(abs, jsonPath));
      // Si jsonPath ya es absoluto o relativo al cwd, path.resolve lo maneja.
      files = lhrFiles.filter((file) => fs.existsSync(file));
    } catch {
      files = [];
    }
  }
  if (files.length === 0) {
    files = fs
      .readdirSync(abs)
      .filter((name) => name.endsWith('.json') && name !== 'manifest.json')
      .map((name) => path.join(abs, name));
  }
  return files
    .map((file) => {
      try {
        return extractLighthouseMetrics(
          JSON.parse(fs.readFileSync(file, 'utf8'))
        );
      } catch {
        return null;
      }
    })
    .filter(Boolean);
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
  if (!args['runs-dir'] || !args.out) {
    console.error('✖ --runs-dir y --out son obligatorios');
    return 2;
  }
  const thresholds = {
    lcpMs:
      args['lcp-ms'] !== undefined
        ? Number(args['lcp-ms'])
        : DEFAULT_THRESHOLDS.lcpMs,
    tbtMs:
      args['tbt-ms'] !== undefined
        ? Number(args['tbt-ms'])
        : DEFAULT_THRESHOLDS.tbtMs,
    maxBytes:
      args['max-bytes'] !== undefined
        ? Number(args['max-bytes'])
        : DEFAULT_THRESHOLDS.maxBytes,
  };
  const dispersionMax =
    args['dispersion-max'] !== undefined
      ? Number(args['dispersion-max'])
      : DEFAULT_DISPERSION_MAX;
  const runs = readRunsFromDir(args['runs-dir']);
  const result = evaluateLighthouse({
    runs,
    thresholds,
    dispersionMax,
    dispersionMeasured: args['dispersion-measured'] === 'true',
  });
  const report = {
    version: 1,
    kind: 'stage8-lighthouse-verdict',
    generatedAt: new Date().toISOString(),
    ...result,
  };
  const outPath = path.resolve(args.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);

  console.log(
    `Lighthouse budget: ${report.status}${report.warnOnly ? ' (warn-only: dispersión no medida)' : ''}`
  );
  if (report.medians) {
    console.log(
      `  medianas: LCP=${report.medians.lcpMs}ms TBT=${report.medians.tbtMs}ms bytes=${report.medians.totalBytes}`
    );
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
