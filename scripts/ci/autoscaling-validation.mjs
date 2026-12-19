#!/usr/bin/env node

// ============================================================================
// autoscaling-validation.mjs — validación de auto-scaling de Stage 8
// (change `ci-stage8-autoscaling-validation`).
// ============================================================================
// Entradas:
//   --staging-hpa   JSON de `kubectl get hpa -o json` en staging
//   --prod-hpa      JSON de `kubectl get hpa -o json` en producción
//   --observations  JSON producido por `autoscaling-observe.mjs`
//   --out           reporte JSON de salida
//   --target-p95-ms (opcional) p95 objetivo de recuperación
//   --window-seconds (opcional, default 300) ventana máxima decisión→recuperado
//
// Verifica:
//   1. HPA staging idéntico a prod (spec normalizado) y con `behavior`
//      explícito (scaleUp + scaleDown).
//   2. Decisión de escalar → réplicas Ready → p95 recuperado.
//   3. Scale-in tras bajar la carga.
//   4. Nivel nodo NO validado si staging no escala nodos como producción.
//
// Salida: `autoscaling-validation.json` con status PASS | FAIL | N/A.
// Exit 0 en PASS/N/A; 1 en FAIL (fail-closed).
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function stableStringify(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

function normalizeBehavior(behavior) {
  if (!behavior || typeof behavior !== 'object') return null;
  const part = (value) => {
    if (!value || typeof value !== 'object') return null;
    const out = {};
    if (Array.isArray(value.policies)) out.policies = value.policies;
    if (value.stabilizationWindowSeconds !== undefined)
      out.stabilizationWindowSeconds = value.stabilizationWindowSeconds;
    if (value.selectPolicy !== undefined) out.selectPolicy = value.selectPolicy;
    return Object.keys(out).length > 0 ? out : null;
  };
  const scaleUp = part(behavior.scaleUp);
  const scaleDown = part(behavior.scaleDown);
  if (!scaleUp && !scaleDown) return null;
  return { scaleUp, scaleDown };
}

/** Lista HPA normalizada (spec comparable, sin metadata ruidosa). */
export function normalizeHpaList(doc) {
  const items = Array.isArray(doc?.items) ? doc.items : doc?.spec ? [doc] : [];
  return items
    .map((hpa) => ({
      name: hpa?.metadata?.name ?? '',
      target: hpa?.spec?.scaleTargetRef ?? null,
      minReplicas: hpa?.spec?.minReplicas ?? 1,
      maxReplicas: hpa?.spec?.maxReplicas ?? null,
      metrics: hpa?.spec?.metrics ?? [],
      behavior: normalizeBehavior(hpa?.spec?.behavior),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Paridad staging↔prod y `behavior` explícito. */
export function evaluateHpaParity({ stagingHpa, prodHpa }) {
  const staging = normalizeHpaList(stagingHpa);
  const prod = normalizeHpaList(prodHpa);
  const errors = [];

  if (staging.length === 0) errors.push('HPA ausente en staging');
  if (prod.length === 0) errors.push('HPA ausente en producción');

  const identical =
    staging.length > 0 &&
    prod.length > 0 &&
    stableStringify(staging) === stableStringify(prod);
  if (!identical && staging.length > 0 && prod.length > 0) {
    errors.push('HPA staging no es idéntico a producción');
  }

  const behaviorExplicit =
    staging.length > 0 &&
    staging.every(
      (hpa) =>
        hpa.behavior !== null &&
        hpa.behavior.scaleUp !== null &&
        hpa.behavior.scaleDown !== null
    );
  if (!behaviorExplicit) {
    errors.push('HPA sin behavior explícito (scaleUp + scaleDown)');
  }

  return { identical, behaviorExplicit, errors, staging, prod };
}

const byAt = (a, b) => Date.parse(a.at) - Date.parse(b.at);

/**
 * Evalúa la medición scale-out → p95 recuperado y scale-in.
 *
 * observations = {
 *   loadStartAt, loadDropAt,
 *   samples: [{ at, desiredReplicas, readyReplicas, p95Ms }],
 *   nodeLevel: { expected, scaled }
 * }
 */
export function evaluateAutoscaling({
  parity,
  observations,
  targetP95Ms,
  maxWindowSeconds = 300,
}) {
  const errors = [...(parity?.errors ?? [])];
  const samples = [...(observations?.samples ?? [])]
    .filter((s) => s && !Number.isNaN(Date.parse(s.at)))
    .sort(byAt);
  if (samples.length === 0) {
    errors.push('sin muestras de observación');
  }

  const loadStartForBaseline = Date.parse(observations?.loadStartAt ?? '');
  const preLoadSamples = Number.isNaN(loadStartForBaseline)
    ? []
    : samples.filter((s) => Date.parse(s.at) < loadStartForBaseline);
  const baseline =
    preLoadSamples[preLoadSamples.length - 1] ?? samples[0] ?? {};
  const baselineReplicas = Math.max(
    baseline.readyReplicas ?? 0,
    baseline.desiredReplicas ?? 0
  );
  const baselineP95 = baseline.p95Ms ?? null;

  const loadStart = Date.parse(observations?.loadStartAt ?? '');
  const loadDrop = Date.parse(observations?.loadDropAt ?? '');
  if (Number.isNaN(loadStart)) errors.push('loadStartAt inválido');
  if (Number.isNaN(loadDrop)) errors.push('loadDropAt inválido');

  const scaleOut = { baselineReplicas, decisionAt: null, readyAt: null };
  let decision = null;
  if (samples.length > 0 && !Number.isNaN(loadStart)) {
    decision = samples.find(
      (s) =>
        Date.parse(s.at) >= loadStart &&
        (s.desiredReplicas ?? 0) > baselineReplicas
    );
  }
  if (!decision) {
    errors.push('no se observó decisión de escalar tras iniciar la carga');
  } else {
    scaleOut.decisionAt = decision.at;
    const ready = samples.find(
      (s) =>
        Date.parse(s.at) >= Date.parse(decision.at) &&
        (s.readyReplicas ?? 0) >= (decision.desiredReplicas ?? 0) &&
        (s.readyReplicas ?? 0) > baselineReplicas
    );
    if (!ready) {
      errors.push(
        'no se observaron réplicas Ready tras la decisión de escalar'
      );
    } else {
      scaleOut.readyAt = ready.at;
      const decisionMs = Date.parse(decision.at);
      if ((Date.parse(ready.at) - decisionMs) / 1000 > maxWindowSeconds) {
        errors.push(
          `réplicas Ready fuera de ventana (${maxWindowSeconds}s) tras la decisión`
        );
      }
      const threshold = targetP95Ms ?? baselineP95;
      if (threshold === null || threshold === undefined) {
        errors.push(
          'p95 objetivo/baseline ausente: no se puede evaluar recuperación'
        );
      } else {
        const recovered = samples.find(
          (s) =>
            Date.parse(s.at) >= Date.parse(ready.at) &&
            (Number.isNaN(loadDrop) || Date.parse(s.at) <= loadDrop) &&
            typeof s.p95Ms === 'number' &&
            s.p95Ms <= threshold
        );
        if (!recovered) {
          errors.push(`p95 no recuperado (objetivo ${threshold} ms)`);
        } else {
          scaleOut.p95RecoveredAt = recovered.at;
          if (
            (Date.parse(recovered.at) - decisionMs) / 1000 >
            maxWindowSeconds
          ) {
            errors.push(
              `p95 recuperado fuera de ventana (${maxWindowSeconds}s) tras la decisión`
            );
          }
        }
      }
    }
  }

  const scaleIn = { decisionAt: null, baselineReplicas };
  if (!Number.isNaN(loadDrop)) {
    const back = samples.find(
      (s) =>
        Date.parse(s.at) >= loadDrop &&
        (s.desiredReplicas ?? Infinity) <= baselineReplicas
    );
    if (!back) {
      errors.push('no se observó scale-in tras bajar la carga');
    } else {
      scaleIn.decisionAt = back.at;
    }
  }

  const nodeExpected = observations?.nodeLevel?.expected === true;
  const nodeScaled = observations?.nodeLevel?.scaled === true;
  const nodeLevelValidated = nodeExpected ? nodeScaled : null;
  const nodeLevelNote =
    nodeExpected && !nodeScaled
      ? 'nivel nodo NO validado'
      : nodeExpected
        ? 'nivel nodo validado'
        : 'nivel nodo no aplica (staging no escala nodos como producción)';

  return {
    status: errors.length > 0 ? 'FAIL' : 'PASS',
    errors,
    parity: {
      identical: parity?.identical === true,
      behaviorExplicit: parity?.behaviorExplicit === true,
    },
    scaleOut,
    scaleIn,
    nodeLevel: { expected: nodeExpected, scaled: nodeScaled },
    nodeLevelValidated,
    nodeLevelNote,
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
  const required = ['staging-hpa', 'prod-hpa', 'observations', 'out'];
  const missing = required.filter((key) => !args[key]);
  if (missing.length > 0) {
    console.error(
      `✖ Argumentos obligatorios ausentes: ${missing.map((k) => `--${k}`).join(', ')}`
    );
    return 2;
  }

  const parity = evaluateHpaParity({
    stagingHpa: readJson(args['staging-hpa']),
    prodHpa: readJson(args['prod-hpa']),
  });
  const observations = readJson(args.observations);
  const targetP95Ms =
    args['target-p95-ms'] !== undefined
      ? Number(args['target-p95-ms'])
      : undefined;
  const maxWindowSeconds =
    args['window-seconds'] !== undefined ? Number(args['window-seconds']) : 300;

  const result = evaluateAutoscaling({
    parity,
    observations,
    targetP95Ms,
    maxWindowSeconds,
  });
  const report = {
    version: 1,
    kind: 'stage8-autoscaling-validation',
    generatedAt: new Date().toISOString(),
    ...result,
  };

  const outPath = path.resolve(args.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);

  console.log(`Auto-scaling validation: ${report.status}`);
  console.log(
    `  parity identical=${report.parity.identical} behaviorExplicit=${report.parity.behaviorExplicit}`
  );
  console.log(`  nodeLevel: ${report.nodeLevelNote}`);
  if (report.errors.length > 0) {
    for (const error of report.errors) console.error(`  ✖ ${error}`);
  }
  return report.status === 'FAIL' ? 1 : 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
