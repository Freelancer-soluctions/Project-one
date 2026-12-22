#!/usr/bin/env node

// ============================================================================
// stage10-canary-analysis-rollback.mjs — Gate de canary analysis y
// auto-rollback de Argo Rollouts (change `cd-stage10-canary-analysis-rollback`).
// ============================================================================
// Valida (fail-closed) los manifests de `deploy/argo-rollouts` contra el
// baseline versionado de Stage 8 (`e2e/performance/baseline.json`) y, cuando
// se entrega un AnalysisRun (`--analysis-run`), evalua sus resultados:
//   1. Toda successCondition exige len(result) > 0: datos vacios NO aprueban.
//   2. Umbrales de error/latencia tomados del baseline Stage 8; baseline
//      ausente o invalido → FAIL.
//   3. Minimo de requests antes de puntuar: advisory hasta definir el valor;
//      una vez definido (`--min-requests` / STAGE10_CANARY_MIN_REQUESTS),
//      bloqueante. Por debajo del minimo → poco trafico.
//   4. Inconcluso → pausa el rollout en su paso hasta decision humana
//      (resume/abort); no se auto-aprueba.
//   5. Fallo → aborta y devuelve el peso del canary a 0 (Auto-rollback [FF]).
//   6. Poco trafico → extender la duracion del paso o aceptar canary solo de
//      salud (error/latencia gruesa).
//   7. Steps canary 5 -> 25 -> 50 -> 100, cada paso con su analysis.
//
// Uso:
//   node scripts/ci/stage10-canary-analysis-rollback.mjs \
//     [--manifests deploy/argo-rollouts] \
//     [--baseline e2e/performance/baseline.json] \
//     [--analysis-run <analysisrun.json>] \
//     [--min-requests <n>] [--low-traffic-policy extend|health-only] \
//     [--now <iso>] [--out stage10-reports/canary-analysis-rollback.json]
// Exit 0 PASS, 1 FAIL, 2 error de uso, 3 PAUSA (inconcluso / poco trafico).
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseAllDocuments } from 'yaml';

export const REPORT_KIND = 'stage10-canary-analysis-rollback';
export const CANARY_WEIGHTS = [5, 25, 50, 100];
export const DEFAULT_MANIFEST_DIR = 'deploy/argo-rollouts';
export const DEFAULT_BASELINE_PATH = 'e2e/performance/baseline.json';
export const LOW_TRAFFIC_POLICIES = ['extend', 'health-only'];
const EMPTY_DATA_GUARD_RE = /\blen\s*\(\s*result\s*\)\s*>\s*0\b/;

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function toNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim())) {
    return Number.parseFloat(value.trim());
  }
  return null;
}

function parsePositiveInt(value) {
  const raw = value === undefined || value === null ? '' : String(value).trim();
  if (raw === '') return { defined: false, value: null, valid: true };
  if (!/^\d+$/.test(raw)) return { defined: true, value: null, valid: false };
  const parsed = Number.parseInt(raw, 10);
  if (parsed <= 0) return { defined: true, value: null, valid: false };
  return { defined: true, value: parsed, valid: true };
}

/**
 * Valida el baseline de Stage 8 (thresholds numericos errorRate y p95Ms).
 * Ausente o invalido → FAIL (fail-closed).
 */
export function evaluateBaseline(baseline = null) {
  const errors = [];
  if (!isPlainObject(baseline) || !isPlainObject(baseline.thresholds)) {
    return {
      status: 'FAIL',
      errors: [
        'baseline.json de Stage 8 ausente o invalido (thresholds requeridos, fail-closed)',
      ],
      thresholds: null,
    };
  }
  const p95Ms = toNumber(baseline.thresholds.p95Ms);
  const errorRate = toNumber(baseline.thresholds.errorRate);
  if (p95Ms === null) {
    errors.push('baseline.json sin threshold p95Ms numerico (fail-closed)');
  }
  if (errorRate === null) {
    errors.push('baseline.json sin threshold errorRate numerico (fail-closed)');
  }
  return {
    status: errors.length === 0 ? 'PASS' : 'FAIL',
    errors,
    thresholds:
      p95Ms === null || errorRate === null ? null : { p95Ms, errorRate },
  };
}

function metricKindFromName(name) {
  const clean = normalizeText(name).toLowerCase();
  if (clean.includes('error')) return 'errorRate';
  if (
    clean.includes('latency') ||
    clean.includes('p95') ||
    clean.includes('duration')
  ) {
    return 'p95Ms';
  }
  if (clean.includes('request') || clean.includes('volume')) return 'requests';
  return 'other';
}

function parseThresholdFromCondition(condition) {
  const match = /result\s*\[\s*0\s*\]\s*[<>]=?\s*([0-9]+(?:\.[0-9]+)?)/.exec(
    condition
  );
  if (!match) return null;
  const parsed = Number.parseFloat(match[1]);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Valida la successCondition de cada metrica de un AnalysisTemplate:
 * exige `len(result) > 0` y (para error/latencia) el threshold del baseline.
 */
function evaluateAnalysisTemplate(template, baselineThresholds) {
  const errors = [];
  const warnings = [];
  const metrics = [];
  const name =
    normalizeText(template?.metadata?.name) || '(AnalysisTemplate sin nombre)';
  const specMetrics = Array.isArray(template?.spec?.metrics)
    ? template.spec.metrics
    : [];
  if (specMetrics.length === 0) {
    errors.push(`${name}: sin metrics (fail-closed)`);
    return { name, metrics, errors, warnings };
  }
  for (const metric of specMetrics) {
    const metricName = normalizeText(metric?.name) || '(sin nombre)';
    const provider = isPlainObject(metric?.provider) ? metric.provider : {};
    const prometheus = isPlainObject(provider.prometheus)
      ? provider.prometheus
      : null;
    if (!prometheus) {
      errors.push(`${name}/${metricName}: provider prometheus requerido`);
    } else {
      if (!normalizeText(prometheus.address)) {
        errors.push(
          `${name}/${metricName}: provider.prometheus.address requerido`
        );
      }
      if (!normalizeText(prometheus.query)) {
        errors.push(
          `${name}/${metricName}: provider.prometheus.query requerido`
        );
      }
    }
    const successCondition = normalizeText(metric?.successCondition);
    if (!successCondition) {
      errors.push(
        `${name}/${metricName}: successCondition ausente (fail-closed)`
      );
    } else if (!EMPTY_DATA_GUARD_RE.test(successCondition)) {
      errors.push(
        `${name}/${metricName}: successCondition sin "len(result) > 0" (datos vacios NO deben aprobar, fail-closed)`
      );
    }
    const failureLimit = toNumber(metric?.failureLimit);
    if (failureLimit === null || failureLimit < 1) {
      errors.push(
        `${name}/${metricName}: failureLimit >= 1 requerido para auto-rollback (fail-closed)`
      );
    } else if (failureLimit !== 1) {
      errors.push(
        `${name}/${metricName}: failureLimit debe ser 1 (fallo aborta al primer intento)`
      );
    }
    const inconclusiveLimit = toNumber(metric?.inconclusiveLimit);
    if (inconclusiveLimit === null || inconclusiveLimit < 1) {
      errors.push(
        `${name}/${metricName}: inconclusiveLimit >= 1 requerido (inconcluso pausa hasta decision humana)`
      );
    }
    const kind = metricKindFromName(metricName);
    let threshold = null;
    if (successCondition && (kind === 'errorRate' || kind === 'p95Ms')) {
      threshold = parseThresholdFromCondition(successCondition);
      const expected = baselineThresholds ? baselineThresholds[kind] : null;
      if (threshold === null) {
        errors.push(
          `${name}/${metricName}: successCondition sin threshold numerico parseable`
        );
      } else if (expected !== null && threshold !== expected) {
        errors.push(
          `${name}/${metricName}: threshold ${threshold} != baseline Stage 8 ${kind} ${expected} (fail-closed)`
        );
      }
    }
    metrics.push({
      name: metricName,
      kind,
      threshold,
      successCondition: successCondition || null,
      failureLimit,
      inconclusiveLimit,
    });
  }
  return { name, metrics, errors, warnings };
}

function evaluateRollout(rollout, templateNames) {
  const errors = [];
  const warnings = [];
  const name = normalizeText(rollout?.metadata?.name) || '(Rollout sin nombre)';
  const apiVersion = normalizeText(rollout?.apiVersion);
  if (!apiVersion.startsWith('argoproj.io/')) {
    errors.push(
      `${name}: apiVersion de Rollout invalida (${apiVersion || 'ausente'})`
    );
  }
  const canary = rollout?.spec?.strategy?.canary;
  if (!isPlainObject(canary)) {
    errors.push(`${name}: spec.strategy.canary ausente (fail-closed)`);
    return { name, weights: [], analyses: 0, errors, warnings };
  }
  const abortDelay = toNumber(canary.abortScaleDownDelaySeconds);
  if (abortDelay === null || abortDelay < 0) {
    errors.push(
      `${name}: abortScaleDownDelaySeconds requerido para auto-rollback [FF] (fail-closed)`
    );
  }
  const steps = Array.isArray(canary.steps) ? canary.steps : [];
  if (steps.length === 0) {
    errors.push(`${name}: strategy.canary.steps vacio (fail-closed)`);
  }
  const weights = [];
  const sequence = [];
  for (const step of steps) {
    if (isPlainObject(step) && step.setWeight !== undefined) {
      const weight = toNumber(step.setWeight);
      if (weight === null) {
        errors.push(
          `${name}: setWeight invalido (${JSON.stringify(step.setWeight)})`
        );
        continue;
      }
      weights.push(weight);
      sequence.push({ type: 'weight', value: weight });
      continue;
    }
    if (isPlainObject(step) && isPlainObject(step.analysis)) {
      const templates = Array.isArray(step.analysis.templates)
        ? step.analysis.templates
        : [];
      const names = templates
        .map((item) => normalizeText(item?.templateName))
        .filter((item) => item !== '');
      if (names.length === 0) {
        errors.push(`${name}: step analysis sin templateName (fail-closed)`);
      }
      for (const templateName of names) {
        if (!templateNames.has(templateName)) {
          errors.push(
            `${name}: step analysis referencia AnalysisTemplate inexistente "${templateName}"`
          );
        }
      }
      sequence.push({ type: 'analysis', templates: names });
      continue;
    }
    errors.push(
      `${name}: step no reconocido (${JSON.stringify(step)}): solo setWeight/analysis soportados`
    );
  }
  const expected = CANARY_WEIGHTS.join(',');
  if (weights.join(',') !== expected) {
    errors.push(
      `${name}: traffic shifting debe ser ${CANARY_WEIGHTS.join('->')}% (encontrado: ${weights.length > 0 ? weights.join('->') : '(ninguno)'})`
    );
  }
  const expectedSequence = CANARY_WEIGHTS.length * 2;
  const hasAnalysisPerStep =
    sequence.length === expectedSequence &&
    CANARY_WEIGHTS.every(
      (weight, index) =>
        sequence[index * 2]?.type === 'weight' &&
        sequence[index * 2]?.value === weight &&
        sequence[index * 2 + 1]?.type === 'analysis'
    );
  if (!hasAnalysisPerStep) {
    errors.push(
      `${name}: cada peso (${CANARY_WEIGHTS.join(', ')}) debe ir seguido de su propio analysis`
    );
  }
  return {
    name,
    weights,
    analyses: sequence.filter((item) => item.type === 'analysis').length,
    errors,
    warnings,
  };
}

/**
 * Evalua los manifests de Argo Rollouts (Rollout + AnalysisTemplates).
 * Acepta una lista de documentos ya parseados (`docs`).
 */
export function evaluateManifests({
  docs = [],
  baseline = null,
  minRequests = null,
} = {}) {
  const errors = [];
  const warnings = [];
  const baselineResult = evaluateBaseline(baseline);
  errors.push(...baselineResult.errors);
  const items = [];
  for (const doc of Array.isArray(docs) ? docs : []) {
    if (!isPlainObject(doc)) continue;
    if (
      String(doc.kind ?? '').toLowerCase() === 'list' &&
      Array.isArray(doc.items)
    ) {
      items.push(...doc.items.filter(isPlainObject));
    } else {
      items.push(doc);
    }
  }
  const rollouts = items.filter(
    (item) => String(item.kind ?? '').toLowerCase() === 'rollout'
  );
  const templates = items.filter(
    (item) => String(item.kind ?? '').toLowerCase() === 'analysistemplate'
  );
  if (rollouts.length === 0) {
    errors.push('sin Rollout en los manifests (fail-closed)');
  }
  if (templates.length === 0) {
    errors.push('sin AnalysisTemplate en los manifests (fail-closed)');
  }
  const templateResults = templates.map((template) =>
    evaluateAnalysisTemplate(template, baselineResult.thresholds)
  );
  const templateNames = new Set(templateResults.map((item) => item.name));
  for (const template of templateResults) {
    errors.push(...template.errors);
    warnings.push(...template.warnings);
  }
  const rolloutResults = rollouts.map((rollout) =>
    evaluateRollout(rollout, templateNames)
  );
  for (const rollout of rolloutResults) {
    errors.push(...rollout.errors);
    warnings.push(...rollout.warnings);
  }
  const minReq = parsePositiveInt(minRequests);
  if (!minReq.defined) {
    warnings.push(
      'minimo de requests sin definir: scoring en modo advisory (task 1.5 pendiente)'
    );
  } else if (!minReq.valid) {
    errors.push(
      `min-requests invalido: "${minRequests}" (entero > 0, fail-closed)`
    );
  }
  return {
    status: errors.length === 0 ? 'PASS' : 'FAIL',
    errors,
    warnings,
    minRequests: {
      status: !minReq.defined
        ? 'ADVISORY'
        : minReq.valid
          ? 'ENFORCED'
          : 'INVALID',
      value: minReq.value,
    },
    rollouts: rolloutResults,
    analysisTemplates: templateResults,
  };
}

function parseAnalysisFile(filePath) {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    return { docs: [], error: `archivo ausente: ${filePath}` };
  }
  try {
    const content = fs.readFileSync(resolved, 'utf8');
    const parsed = parseAllDocuments(content);
    for (const doc of parsed) {
      if (Array.isArray(doc.errors) && doc.errors.length > 0) {
        throw doc.errors[0];
      }
    }
    return { docs: parsed.map((doc) => doc.toJS()), error: null };
  } catch (error) {
    return {
      docs: [],
      error: `manifest invalido en ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

function listManifestFiles(inputPaths = []) {
  const files = [];
  const walk = (target) => {
    const abs = path.resolve(target);
    if (!fs.existsSync(abs)) return;
    const stat = fs.statSync(abs);
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        walk(path.join(abs, entry.name));
      }
      return;
    }
    if (stat.isFile() && /\.(ya?ml|json)$/i.test(abs)) files.push(abs);
  };
  for (const input of inputPaths) walk(input);
  return files.sort();
}

/**
 * Evalua un AnalysisRun (datos de Prometheus por metrica).
 * - datos vacios (sin muestras) → FAIL (len(result) == 0 NO aprueba).
 * - umbral excedido → FAIL (abort, peso canary a 0).
 * - inconcluso → INCONCLUSIVE (action pause; decision humana).
 * - poco trafico (minimo de requests definido y no alcanzado, o advisory
 *   sin definir) → LOW-TRAFFIC (action extend | health-only).
 */
export function evaluateAnalysisRun({
  analysisRun = null,
  baseline = null,
  minRequests = null,
  lowTrafficPolicy = 'extend',
} = {}) {
  const errors = [];
  const warnings = [];
  const baselineResult = evaluateBaseline(baseline);
  errors.push(...baselineResult.errors);
  if (!isPlainObject(analysisRun)) {
    return {
      status: 'FAIL',
      verdict: 'FAIL',
      action: 'abort',
      canaryWeight: 0,
      autoRollback: true,
      errors: [...errors, 'AnalysisRun ausente o invalido (fail-closed)'],
      warnings,
      metrics: [],
      minRequests: { status: 'UNKNOWN', value: null },
      humanDecision: null,
    };
  }
  if (String(analysisRun.kind ?? '').toLowerCase() !== 'analysisrun') {
    errors.push(
      `kind inesperado: ${analysisRun.kind ?? '(ausente)'} (se espera AnalysisRun)`
    );
  }
  const policy = LOW_TRAFFIC_POLICIES.includes(lowTrafficPolicy)
    ? lowTrafficPolicy
    : null;
  if (!policy) {
    errors.push(
      `low-traffic-policy invalida: "${lowTrafficPolicy}" (se espera ${LOW_TRAFFIC_POLICIES.join(' | ')}, fail-closed)`
    );
  }
  const minReq = parsePositiveInt(minRequests);
  if (minReq.defined && !minReq.valid) {
    errors.push(
      `min-requests invalido: "${minRequests}" (entero > 0, fail-closed)`
    );
  }
  const thresholds = baselineResult.thresholds;
  const metricResults = Array.isArray(analysisRun?.status?.metricResults)
    ? analysisRun.status.metricResults
    : [];
  if (metricResults.length === 0) {
    errors.push(
      'AnalysisRun sin status.metricResults (fail-closed, sin datos no aprueba)'
    );
  }
  const phase = normalizeText(analysisRun?.status?.phase);
  let inconclusive = false;
  let lowTraffic = false;
  let observedRequests = null;
  const metrics = [];
  for (const metricResult of metricResults) {
    const name = normalizeText(metricResult?.name) || '(sin nombre)';
    const kind = metricKindFromName(name);
    const measurements = Array.isArray(metricResult?.measurements)
      ? metricResult.measurements
      : [];
    const samples = measurements
      .map((item) => toNumber(item?.value))
      .filter((value) => value !== null);
    if (samples.length === 0) {
      errors.push(
        `${name}: len(result) == 0 — datos vacios NO aprueban (fail-closed)`
      );
      metrics.push({ name, kind, samples, ok: false });
      continue;
    }
    let metricOk = true;
    if (kind === 'errorRate' && thresholds) {
      const exceeded = samples.some((value) => value >= thresholds.errorRate);
      if (exceeded) {
        metricOk = false;
        errors.push(
          `${name}: errorRate ${Math.max(...samples)} >= baseline ${thresholds.errorRate} — FAIL`
        );
      }
    }
    if (kind === 'p95Ms' && thresholds) {
      const exceeded = samples.some((value) => value >= thresholds.p95Ms);
      if (exceeded) {
        metricOk = false;
        errors.push(
          `${name}: p95Ms ${Math.max(...samples)} >= baseline ${thresholds.p95Ms} — FAIL`
        );
      }
    }
    if (kind === 'requests') {
      const total = samples.reduce((sum, value) => sum + value, 0);
      observedRequests =
        observedRequests === null ? total : Math.max(observedRequests, total);
      if (minReq.defined && minReq.valid && total < minReq.value) {
        lowTraffic = true;
        metricOk = false;
        warnings.push(
          `${name}: requests ${total} < minimo ${minReq.value} — poco trafico (${policy ?? 'extend'})`
        );
      }
    }
    const metricPhase = normalizeText(metricResult?.phase).toLowerCase();
    if (metricPhase === 'failed' || metricPhase === 'error') {
      metricOk = false;
      errors.push(`${name}: phase ${metricPhase} — FAIL`);
    }
    if (
      metricPhase === 'inconclusive' ||
      metricPhase === 'running' ||
      metricPhase === 'pending'
    ) {
      inconclusive = true;
      warnings.push(
        `${name}: phase ${metricPhase || '(vacía)'} — inconcluso, pausa hasta decision humana`
      );
    }
    metrics.push({ name, kind, samples, ok: metricOk });
  }
  const normalizedPhase = phase.toLowerCase();
  if (normalizedPhase === 'failed' || normalizedPhase === 'error') {
    errors.push(`AnalysisRun phase ${phase} — FAIL`);
  } else if (
    normalizedPhase === 'inconclusive' ||
    normalizedPhase === 'running' ||
    normalizedPhase === 'pending'
  ) {
    inconclusive = true;
    warnings.push(
      `AnalysisRun phase ${phase || '(vacía)'} — inconcluso, pausa hasta decision humana (resume/abort)`
    );
  } else if (
    normalizedPhase !== '' &&
    normalizedPhase !== 'successful' &&
    normalizedPhase !== 'passed'
  ) {
    errors.push(`AnalysisRun phase desconocida: ${phase} (fail-closed)`);
  }
  if (!minReq.defined) {
    warnings.push(
      'minimo de requests sin definir: scoring en modo advisory (task 1.5 pendiente)'
    );
  }
  let verdict;
  let action;
  let canaryWeight;
  let autoRollback = false;
  let humanDecision = null;
  if (errors.length > 0) {
    verdict = 'FAIL';
    action = 'abort';
    canaryWeight = 0;
    autoRollback = true;
  } else if (inconclusive) {
    verdict = 'INCONCLUSIVE';
    action = 'pause';
    canaryWeight = null;
    humanDecision = 'resume|abort';
  } else if (lowTraffic) {
    verdict = 'LOW-TRAFFIC';
    action = policy === 'health-only' ? 'health-only' : 'extend';
    canaryWeight = null;
    warnings.push(
      action === 'health-only'
        ? 'poco trafico: canary solo de salud (error/latencia gruesa); no promete detectar regresiones sutiles'
        : 'poco trafico: extender la duracion del paso antes de puntuar'
    );
  } else {
    verdict = 'PASS';
    action = 'continue';
    canaryWeight = null;
  }
  return {
    status: verdict,
    verdict,
    action,
    canaryWeight,
    autoRollback,
    humanDecision,
    phase: phase || null,
    observedRequests,
    minRequests: {
      status: !minReq.defined
        ? 'ADVISORY'
        : minReq.valid
          ? 'ENFORCED'
          : 'INVALID',
      value: minReq.value,
    },
    metrics,
    errors,
    warnings,
  };
}

/**
 * Evalua el gate completo: manifests + (opcional) AnalysisRun.
 */
export function evaluateGate({
  docs = [],
  manifestPaths = [],
  manifestErrors = [],
  baseline = null,
  analysisRun = null,
  minRequests = null,
  lowTrafficPolicy = 'extend',
  now = new Date(),
  analysisRunErrors = [],
} = {}) {
  const manifest = evaluateManifests({ docs, baseline, minRequests });
  const errors = [...manifestErrors, ...manifest.errors];
  const warnings = [...manifest.warnings];
  let analysis = null;
  if (analysisRun !== null || analysisRunErrors.length > 0) {
    analysis = evaluateAnalysisRun({
      analysisRun,
      baseline,
      minRequests,
      lowTrafficPolicy,
    });
    errors.push(...analysisRunErrors, ...analysis.errors);
    warnings.push(...analysis.warnings);
  }
  let verdict = 'PASS';
  if (errors.length > 0) verdict = 'FAIL';
  else if (analysis?.verdict === 'INCONCLUSIVE') verdict = 'INCONCLUSIVE';
  else if (analysis?.verdict === 'LOW-TRAFFIC') verdict = 'LOW-TRAFFIC';
  const action =
    verdict === 'FAIL' ? 'abort' : analysis ? analysis.action : 'continue';
  const canaryWeight =
    verdict === 'FAIL' ? 0 : (analysis?.canaryWeight ?? null);
  return {
    version: 1,
    kind: REPORT_KIND,
    generatedAt:
      now instanceof Date ? now.toISOString() : new Date(now).toISOString(),
    verdict,
    status: verdict,
    action,
    canaryWeight,
    autoRollback: verdict === 'FAIL',
    humanDecision: verdict === 'INCONCLUSIVE' ? 'resume|abort' : null,
    minRequests: manifest.minRequests,
    manifests: {
      status: manifest.status,
      files: manifestPaths,
      rollouts: manifest.rollouts,
      analysisTemplates: manifest.analysisTemplates,
    },
    analysis,
    warnings,
    errors,
  };
}

function parseArgs(argv) {
  const args = { manifests: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      if (key === 'manifests') args.manifests.push(value);
      else args[key] = value;
      i += 1;
    } else {
      args[key] = 'true';
    }
  }
  return args;
}

function runCli(argv) {
  const args = parseArgs(argv);
  const manifestPaths =
    args.manifests.length > 0 ? args.manifests : [DEFAULT_MANIFEST_DIR];
  const baselinePath = path.resolve(args.baseline || DEFAULT_BASELINE_PATH);
  const outPath = path.resolve(
    args.out || 'stage10-reports/canary-analysis-rollback.json'
  );
  const manifestErrors = [];
  const docs = [];
  for (const input of manifestPaths) {
    if (!fs.existsSync(path.resolve(input))) {
      manifestErrors.push(`manifests inexistentes: ${input}`);
      continue;
    }
    const files = listManifestFiles([input]);
    if (files.length === 0) {
      manifestErrors.push(`sin manifests YAML/JSON en ${input}`);
      continue;
    }
    for (const file of files) {
      const parsed = parseAnalysisFile(file);
      if (parsed.error) manifestErrors.push(parsed.error);
      else docs.push(...parsed.docs);
    }
  }
  let baseline = null;
  if (!fs.existsSync(baselinePath)) {
    manifestErrors.push(
      `baseline ausente: ${args.baseline || DEFAULT_BASELINE_PATH}`
    );
  } else {
    try {
      baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
    } catch (error) {
      manifestErrors.push(
        `baseline invalido: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
  let analysisRun = null;
  const analysisRunErrors = [];
  if (args['analysis-run']) {
    const parsed = parseAnalysisFile(args['analysis-run']);
    if (parsed.error)
      analysisRunErrors.push(`AnalysisRun invalido: ${parsed.error}`);
    else if (parsed.docs.length > 0) analysisRun = parsed.docs[0];
    else analysisRunErrors.push('AnalysisRun vacio (fail-closed)');
  }
  const report = evaluateGate({
    docs,
    manifestPaths,
    manifestErrors,
    baseline,
    analysisRun,
    analysisRunErrors,
    minRequests:
      args['min-requests'] ?? process.env.STAGE10_CANARY_MIN_REQUESTS ?? null,
    lowTrafficPolicy:
      args['low-traffic-policy'] ||
      process.env.STAGE10_LOW_TRAFFIC_POLICY ||
      'extend',
    now: args.now || new Date(),
  });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  if (report.verdict === 'PASS') {
    console.log(
      `✅ Stage 10 canary analysis PASS: ${report.manifests.rollouts.length} Rollout(s), ${report.manifests.analysisTemplates.length} AnalysisTemplate(s) → ${outPath}`
    );
    return 0;
  }
  if (report.verdict === 'INCONCLUSIVE' || report.verdict === 'LOW-TRAFFIC') {
    console.error(
      `⏸️  Stage 10 canary ${report.verdict} (action=${report.action}, decision humana: ${report.humanDecision ?? 'extender/health-only'}):`
    );
    for (const warning of report.warnings) console.error(`   ${warning}`);
    console.error(`   report=${outPath}`);
    return 3;
  }
  console.error(
    '❌ Stage 10 canary analysis FAIL (auto-rollback, peso canary 0):'
  );
  for (const error of report.errors) console.error(`   ${error}`);
  console.error(`   report=${outPath}`);
  return 1;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
