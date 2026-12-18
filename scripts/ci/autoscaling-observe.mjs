#!/usr/bin/env node

// ============================================================================
// autoscaling-observe.mjs — colector de observaciones para la validación de
// auto-scaling de Stage 8 (change `ci-stage8-autoscaling-validation`).
// ============================================================================
// Muestrea durante la carga: réplicas HPA (desired) + réplicas Ready del
// Deployment objetivo (kubectl) y p95 (consulta Prometheus-compatible).
// Escribe `observations.json` con `loadStartAt`, `loadDropAt`, `samples` y
// `nodeLevel` (variables NODE_LEVEL_EXPECTED/NODE_LEVEL_SCALED).
//
// Env:
//   OUT (default observations.json), HPA_NAME, KUBE_NAMESPACE (default default)
//   PROM_URL, PROM_P95_QUERY, OBSERVE_DURATION_SECONDS (obligatorio)
//   LOAD_START_OFFSET_SECONDS (default 5)
//   LOAD_DROP_OFFSET_SECONDS (default 2/3 de la duración)
//   POLL_INTERVAL_SECONDS (default 5)
// ============================================================================

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function summarizeObservations({
  t0,
  samples,
  loadStartOffsetSeconds = 5,
  loadDropOffsetSeconds,
  nodeLevel = { expected: false, scaled: false },
}) {
  const sorted = [...samples].sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at)
  );
  return {
    version: 1,
    kind: 'stage8-autoscaling-observations',
    loadStartAt: new Date(t0 + loadStartOffsetSeconds * 1000).toISOString(),
    loadDropAt: new Date(t0 + loadDropOffsetSeconds * 1000).toISOString(),
    nodeLevel: {
      expected: nodeLevel.expected === true,
      scaled: nodeLevel.scaled === true,
    },
    samples: sorted,
  };
}

/**
 * Recorre `durationSeconds` muestreando con inyección de dependencias
 * (testeable sin kubectl ni Prometheus).
 */
export async function collectObservations({
  readHpa,
  readP95,
  now = Date.now,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  durationSeconds,
  pollIntervalSeconds = 5,
}) {
  const samples = [];
  const errors = [];
  const t0 = now();
  const deadline = t0 + durationSeconds * 1000;

  while (now() <= deadline) {
    const at = new Date(now()).toISOString();
    try {
      const hpa = await readHpa();
      let p95Ms = null;
      try {
        p95Ms = await readP95();
      } catch (error) {
        errors.push(`p95: ${error.message}`);
      }
      samples.push({
        at,
        desiredReplicas: hpa.desiredReplicas ?? 0,
        readyReplicas: hpa.readyReplicas ?? 0,
        p95Ms,
      });
    } catch (error) {
      errors.push(`hpa: ${error.message}`);
    }
    if (now() >= deadline) break;
    await sleep(pollIntervalSeconds * 1000);
  }
  return { t0, samples, errors };
}

function kubectlJson(args) {
  return JSON.parse(
    execFileSync('kubectl', [...args, '-o', 'json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  );
}

function readHpaFromCluster({ hpaName, namespace }) {
  const hpa = kubectlJson(['get', 'hpa', hpaName, '-n', namespace]);
  const targetName =
    hpa?.spec?.scaleTargetRef?.name ??
    hpa?.spec?.scaleTargetRef?.kind ??
    hpaName;
  const deployment = kubectlJson([
    'get',
    'deployment',
    targetName,
    '-n',
    namespace,
  ]);
  return {
    desiredReplicas: hpa?.status?.desiredReplicas ?? 0,
    readyReplicas: deployment?.status?.readyReplicas ?? 0,
  };
}

async function readP95FromPrometheus({ promUrl, query }) {
  if (!promUrl) throw new Error('PROM_URL ausente');
  if (!query) throw new Error('PROM_P95_QUERY ausente');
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
  const hpaName = env.HPA_NAME || 'api';
  const namespace = env.KUBE_NAMESPACE || 'default';
  const pollIntervalSeconds = Number(env.POLL_INTERVAL_SECONDS || 5);
  const loadStartOffsetSeconds = Number(env.LOAD_START_OFFSET_SECONDS || 5);
  const loadDropOffsetSeconds = Number(
    env.LOAD_DROP_OFFSET_SECONDS || Math.round(durationSeconds * (2 / 3))
  );

  const { t0, samples, errors } = await collectObservations({
    readHpa: () => readHpaFromCluster({ hpaName, namespace }),
    readP95: () =>
      readP95FromPrometheus({
        promUrl: env.PROM_URL,
        query: env.PROM_P95_QUERY,
      }),
    durationSeconds,
    pollIntervalSeconds,
  });
  if (errors.length > 0) {
    console.log(`Observaciones con avisos: ${errors.slice(0, 5).join('; ')}`);
  }
  const observations = summarizeObservations({
    t0,
    samples,
    loadStartOffsetSeconds,
    loadDropOffsetSeconds,
    nodeLevel: {
      expected: env.NODE_LEVEL_EXPECTED === 'true',
      scaled: env.NODE_LEVEL_SCALED === 'true',
    },
  });
  const outPath = path.resolve(env.OUT || 'observations.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(observations, null, 2)}\n`);
  console.log(
    `Observaciones escritas: ${outPath} (${samples.length} muestras)`
  );
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  runCli().then((code) => process.exit(code));
}
