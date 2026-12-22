#!/usr/bin/env node

// ============================================================================
// resource-usage.mjs — observación de uso de recursos de Stage 8
// (change `ci-stage8-resource-usage-observation`).
// ============================================================================
// Observación pura, SIN GATE ni threshold (advisory por diseño):
//   - CPU/memoria por pod desde metrics-server (`kubectl top pods --no-headers`)
//     muestreada durante las corridas → artifact `resource-usage.json`.
//   - I/O, pools y FDs solo si staging tiene Prometheus; si no, cada uno queda
//     como `"no disponible"` (non-blocking).
//
// Uso:
//   node scripts/ci/resource-usage.mjs \
//     --samples-dir e2e/performance-reports/resource-samples \
//     --out e2e/performance-reports/resource-usage.json \
//     [--prometheus e2e/performance-reports/prometheus-resources.json]
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const NOT_AVAILABLE = 'no disponible';
export const EXTRA_METRICS = ['io', 'pools', 'fds'];

/** Convierte una cantidad de CPU (`12m`, `1`, `1500000n`) a milicores. */
export function parseCpuMillicores(raw) {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (text === '' || text === '<unknown>') return null;
  const match = /^([0-9.]+)([a-zA-Z]*)$/.exec(text);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  const unit = match[2];
  if (unit === 'n') return value / 1e6;
  if (unit === 'u') return value / 1e3;
  if (unit === 'm') return value;
  if (unit === '') return value * 1000;
  return null;
}

/** Convierte una cantidad de memoria (`128Mi`, `1Gi`, `500Ki`, `1024`) a MiB. */
export function parseMemoryMiB(raw) {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (text === '' || text === '<unknown>') return null;
  const match = /^([0-9.]+)([a-zA-Z]*)$/.exec(text);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  const unit = match[2];
  if (unit === 'Ki') return value / 1024;
  if (unit === 'Mi') return value;
  if (unit === 'Gi') return value * 1024;
  if (unit === 'Ti') return value * 1024 * 1024;
  if (unit === 'K') return (value * 1000) / (1024 * 1024);
  if (unit === 'M') return (value * 1e6) / (1024 * 1024);
  if (unit === 'G') return (value * 1e9) / (1024 * 1024);
  if (unit === '') return value / (1024 * 1024);
  return null;
}

/**
 * Parsea la salida de `kubectl top pods --no-headers`.
 * Formato: `<pod> <cpu> <memory> [extra...]`
 */
export function parseKubectlTop(text) {
  const pods = [];
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('NAME')) continue;
    const parts = trimmed.split(/\s+/);
    if (parts.length < 3) continue;
    // Skip unknown/unavailable pods (kubectl reports "<unknown>" for
    // pods whose metrics aren't ready yet).
    if (parts[0].startsWith('<')) continue;
    const cpuMillicores = parseCpuMillicores(parts[1]);
    const memoryMiB = parseMemoryMiB(parts[2]);
    if (cpuMillicores === null || memoryMiB === null) continue;
    pods.push({ pod: parts[0], cpuMillicores, memoryMiB });
  }
  return pods;
}

function aggregate(values) {
  const clean = values.filter(
    (v) => typeof v === 'number' && Number.isFinite(v)
  );
  if (clean.length === 0)
    return { min: null, max: null, avg: null, samples: 0 };
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const avg = clean.reduce((sum, value) => sum + value, 0) / clean.length;
  return {
    min: Number(min.toFixed(3)),
    max: Number(max.toFixed(3)),
    avg: Number(avg.toFixed(3)),
    samples: clean.length,
  };
}

/**
 * Construye la observación a partir de las muestras (`kubectl top` por archivo)
 * y del archivo opcional de Prometheus. Nunca lanza ni bloquea: la observación
 * no tiene gate.
 */
export function buildResourceObservation({
  samples = [],
  prometheus = null,
  generatedAt = new Date().toISOString(),
}) {
  const byPod = new Map();
  let validSamples = 0;
  for (const sample of samples) {
    if (Array.isArray(sample) && sample.length > 0) validSamples += 1;
    for (const row of Array.isArray(sample) ? sample : []) {
      if (!row?.pod) continue;
      if (!byPod.has(row.pod)) byPod.set(row.pod, { cpu: [], memory: [] });
      byPod.get(row.pod).cpu.push(row.cpuMillicores);
      byPod.get(row.pod).memory.push(row.memoryMiB);
    }
  }

  const pods = {};
  for (const [pod, values] of byPod.entries()) {
    pods[pod] = {
      cpuMillicores: aggregate(values.cpu),
      memoryMiB: aggregate(values.memory),
    };
  }

  const promAvailable =
    prometheus !== null &&
    typeof prometheus === 'object' &&
    (prometheus.available === true ||
      EXTRA_METRICS.some((key) => key in prometheus));
  const extra = { prometheus: promAvailable ? 'available' : NOT_AVAILABLE };
  for (const key of EXTRA_METRICS) {
    if (!promAvailable) {
      extra[key] = NOT_AVAILABLE;
    } else {
      const value = prometheus?.[key];
      extra[key] =
        value === undefined || value === null ? NOT_AVAILABLE : value;
    }
  }

  return {
    version: 1,
    kind: 'stage8-resource-usage',
    generatedAt,
    observationOnly: true,
    gate: 'none',
    thresholds: null,
    samples: validSamples,
    pods,
    extra,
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

export function readSamplesFromDir(dir) {
  if (!dir) return [];
  const abs = path.resolve(dir);
  if (!fs.existsSync(abs)) return [];
  return fs
    .readdirSync(abs)
    .filter((name) => name.startsWith('top-') && name.endsWith('.txt'))
    .sort()
    .map((name) => {
      try {
        return parseKubectlTop(fs.readFileSync(path.join(abs, name), 'utf8'));
      } catch {
        return [];
      }
    });
}

function runCli(argv) {
  const args = parseArgs(argv);
  if (!args.out) {
    console.error('✖ --out es obligatorio');
    return 2;
  }
  const samples = readSamplesFromDir(args['samples-dir']);

  let prometheus = null;
  if (args.prometheus && fs.existsSync(path.resolve(args.prometheus))) {
    try {
      prometheus = JSON.parse(
        fs.readFileSync(path.resolve(args.prometheus), 'utf8')
      );
    } catch (error) {
      console.error(`⚠ Prometheus ilegible: ${error.message}`);
      prometheus = null;
    }
  }

  const report = buildResourceObservation({ samples, prometheus });
  const outPath = path.resolve(args.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);

  console.log(
    `Resource usage (observación, sin gate): ${Object.keys(report.pods).length} pods, ${report.samples} muestras; prometheus=${report.extra.prometheus}`
  );
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
