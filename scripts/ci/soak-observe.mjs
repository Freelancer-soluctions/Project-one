#!/usr/bin/env node

// ============================================================================
// soak-observe.mjs — colector de muestras de memoria (working set) y p95
// durante el soak de Stage 8 (change `ci-stage8-soak-schedule`).
// ============================================================================
// Memoria:
//   - Si hay Prometheus (`PROM_URL` + `PROM_MEM_QUERY`), consulta la query.
//   - Si no, suma `kubectl top pods -n <ns> --no-headers` (metrics-server);
//     opcionalmente filtra pods que contengan `SOAK_POD_PREFIX`.
// p95 (opcional, Prometheus): `PROM_URL` + `PROM_P95_QUERY`.
//
// Salida: `soak-observations.json` con `samples: [{at, workingSetMiB, p95Ms}]`.
// ============================================================================

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMemoryMiB } from './resource-usage.mjs';

export const SOAK_MAX_DURATION_SECONDS = 6 * 60 * 60;

/** Suma la memoria MiB de `kubectl top pods --no-headers`. */
export function sumKubectlTopMemoryMiB(text, podPrefix = '') {
  let total = 0;
  let pods = 0;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('NAME')) continue;
    const parts = trimmed.split(/\s+/);
    if (parts.length < 3) continue;
    if (podPrefix && !parts[0].includes(podPrefix)) continue;
    const memory = parseMemoryMiB(parts[2]);
    if (memory === null) continue;
    total += memory;
    pods += 1;
  }
  return { workingSetMiB: Number(total.toFixed(3)), pods };
}

/**
 * Recorre `durationSeconds` muestreando con inyección de dependencias
 * (testeable sin kubectl ni Prometheus).
 */
export async function collectSoakObservations({
  readMemory,
  readP95 = async () => null,
  now = Date.now,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  durationSeconds,
  pollIntervalSeconds = 60,
}) {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error('durationSeconds obligatorio y > 0');
  }
  const samples = [];
  const errors = [];
  const startedAt = new Date(now()).toISOString();
  const t0 = now();
  const deadline = t0 + durationSeconds * 1000;

  while (now() <= deadline) {
    const at = new Date(now()).toISOString();
    try {
      const memory = await readMemory();
      const workingSetMiB = Number(
        typeof memory === 'object' ? memory?.workingSetMiB : memory
      );
      if (!Number.isFinite(workingSetMiB)) {
        throw new Error('memoria working set sin valor numérico');
      }
      let p95Ms = null;
      try {
        const p95 = await readP95();
        if (typeof p95 === 'number' && Number.isFinite(p95)) p95Ms = p95;
      } catch (error) {
        errors.push(`p95: ${error.message}`);
      }
      samples.push({ at, workingSetMiB, p95Ms });
    } catch (error) {
      errors.push(`memory: ${error.message}`);
    }
    if (now() >= deadline) break;
    await sleep(pollIntervalSeconds * 1000);
  }
  return { startedAt, samples, errors };
}

function readKubectlMemory({ namespace, podPrefix }) {
  const text = execFileSync(
    'kubectl',
    ['top', 'pods', '-n', namespace, '--no-headers'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );
  return sumKubectlTopMemoryMiB(text, podPrefix);
}

async function queryPrometheus({ promUrl, query }) {
  if (!promUrl) throw new Error('PROM_URL ausente');
  if (!query) throw new Error('query ausente');
  const url = `${promUrl.replace(/\/$/, '')}/api/v1/query?query=${encodeURIComponent(query)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const body = await response.json();
  const raw = body?.data?.result?.[0]?.value?.[1];
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error('respuesta sin valor numérico');
  return value;
}

async function runCli() {
  const env = process.env;
  const durationSeconds = Number(env.OBSERVE_DURATION_SECONDS);
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    console.error('✖ OBSERVE_DURATION_SECONDS obligatorio y > 0');
    return 2;
  }
  if (durationSeconds > SOAK_MAX_DURATION_SECONDS) {
    console.error(
      '✖ OBSERVE_DURATION_SECONDS excede 6h (21600s): dividir o fallar'
    );
    return 2;
  }
  const pollIntervalSeconds = Number(env.POLL_INTERVAL_SECONDS || 60);
  const namespace = env.KUBE_NAMESPACE || 'default';
  const podPrefix = env.SOAK_POD_PREFIX || '';
  const usePrometheusMemory = Boolean(env.PROM_URL && env.PROM_MEM_QUERY);
  const memoryBytesToMiB = env.PROM_MEM_UNIT !== 'MiB';

  const { startedAt, samples, errors } = await collectSoakObservations({
    readMemory: async () => {
      if (usePrometheusMemory) {
        const bytes = await queryPrometheus({
          promUrl: env.PROM_URL,
          query: env.PROM_MEM_QUERY,
        });
        return {
          workingSetMiB: memoryBytesToMiB ? bytes / (1024 * 1024) : bytes,
          source: 'prometheus',
        };
      }
      return {
        ...readKubectlMemory({ namespace, podPrefix }),
        source: 'kubectl-top',
      };
    },
    readP95: async () =>
      env.PROM_URL && env.PROM_P95_QUERY
        ? queryPrometheus({
            promUrl: env.PROM_URL,
            query: env.PROM_P95_QUERY,
          })
        : null,
    durationSeconds,
    pollIntervalSeconds,
  });
  if (errors.length > 0) {
    console.log(`Observaciones con avisos: ${errors.slice(0, 5).join('; ')}`);
  }
  const observations = {
    version: 1,
    kind: 'stage8-soak-observations',
    startedAt,
    source: usePrometheusMemory ? 'prometheus' : 'kubectl-top',
    samples,
    errors,
  };
  const outPath = path.resolve(env.OUT || 'soak-observations.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(observations, null, 2)}\n`);
  console.log(
    `Observaciones de soak escritas: ${outPath} (${samples.length} muestras)`
  );
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  runCli().then((code) => process.exit(code));
}
