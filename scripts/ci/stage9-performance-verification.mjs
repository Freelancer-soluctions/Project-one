#!/usr/bin/env node

// ============================================================================
// stage9-performance-verification.mjs — Stage 9 performance record
// verification gate (change `cd-stage9-performance-verification`).
// ============================================================================
// Verifica el record de performance producido en Stage 8 SIN ejecutar ni
// repetir pruebas de carga. Fail-closed en todos los casos de error:
//   1. Disponibilidad: artifact/run record descargable; si expiró o falta →
//      FAIL con razón "artifact expired".
//   2. Integridad: recalcula SHA-256 de cada archivo del run record
//      (`perf-run-record.json`) y del `baseline.json` usado
//      (`baselineSha256`); distinto o ausente → FAIL.
//   3. Enlace exacto: commit + digest del run record == candidato de Stage 10.
//   4. Soak reciente: última corrida de soak exitosa (`perf-run-record.json`
//      tipo soak) de la misma línea de versión y edad <= N días (default 30).
//      Se obtiene de `--soak-record` o del artifact de `stage8-soak.yml` vía
//      GitHub API (token `actions:read`).
//   5. Baseline no aflojado: thresholds del `baseline.json` del run record
//      contra el versionado en `main` (`e2e/performance/baseline.json`).
//   6. Veredicto: `perf-verdict.json` con FAIL en load/spike/unexpected-429 →
//      FAIL; WARN-ONLY se respeta según el modo (`auto` | `warn-only` |
//      `blocking`).
// Descarga por artifact ID (run-id + token `actions:read`, API de GitHub) con
// verificación: artifact expirado → FAIL.
// Salida: reporte `stage9-performance-verification.json` con veredicto
// PASS/FAIL y referencia al record (`--out`).
// Exit 0 PASS, 1 FAIL (incl. errores de uso, fail-closed).
// ============================================================================

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const REPORT_KIND = 'stage9-performance-verification';
export const RUN_RECORD_KIND = 'perf-run-record';
export const VERDICT_KIND = 'stage8-perf-verdict';
export const DEFAULT_SOAK_MAX_AGE_DAYS = 30;
export const BLOCKING_SECTIONS = ['load', 'spike', 'unexpected429'];
export const VALID_MODES = ['auto', 'warn-only', 'blocking'];
export const DEFAULT_BASELINE_PATH = 'e2e/performance/baseline.json';

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const SHA256_RE = /^[0-9a-f]{64}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function lower(value) {
  return normalizeText(value).toLowerCase();
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isDateOnly(value) {
  return (
    typeof value === 'string' &&
    DATE_ONLY_RE.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`))
  );
}

function toDateOnly(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed === '') return null;
  if (isDateOnly(trimmed)) return trimmed;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString().slice(0, 10);
}

function todayFrom(today) {
  if (typeof today === 'string' && today.trim() !== '') {
    const normalized = toDateOnly(today);
    if (normalized) return normalized;
  }
  return new Date().toISOString().slice(0, 10);
}

function isoFrom(now) {
  return now instanceof Date ? now.toISOString() : new Date(now).toISOString();
}

function parsePositiveInt(value, fallback) {
  const raw =
    value === undefined || value === null || String(value).trim() === ''
      ? String(fallback)
      : String(value).trim();
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number.parseInt(raw, 10);
  return parsed > 0 ? parsed : null;
}

function toNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && /^\d+(\.\d+)?$/.test(value.trim())) {
    return Number.parseFloat(value.trim());
  }
  return null;
}

export function sha256File(filePath) {
  return crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.resolve(filePath)))
    .digest('hex');
}

export function sha256Buffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Lista archivos recursivamente bajo un directorio (orden estable).
 */
export function listFilesRecursive(dir) {
  const result = [];
  if (!dir || !fs.existsSync(dir)) return result;
  const walk = (target) => {
    let stat;
    try {
      stat = fs.statSync(target);
    } catch {
      return;
    }
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        walk(path.join(target, entry.name));
      }
      return;
    }
    if (stat.isFile()) result.push(target);
  };
  walk(path.resolve(dir));
  return result.sort();
}

function buildFileIndex(inputDirs) {
  const byBase = new Map();
  const byRel = new Map();
  for (const dir of Array.isArray(inputDirs) ? inputDirs : []) {
    const root = path.resolve(dir);
    for (const file of listFilesRecursive(root)) {
      const base = path.basename(file);
      if (!byBase.has(base)) byBase.set(base, []);
      byBase.get(base).push(file);
      const rel = path.relative(root, file).replace(/\\/g, '/');
      if (!byRel.has(rel)) byRel.set(rel, []);
      byRel.get(rel).push(file);
    }
  }
  return {
    find(relPath) {
      const clean = normalizeText(relPath).replace(/\\/g, '/');
      if (!clean) return null;
      const exact = byRel.get(clean) ?? [];
      if (exact.length > 0) return exact[0];
      const base = path.basename(clean);
      return byBase.get(base)?.[0] ?? null;
    },
  };
}

/**
 * Comprueba integridad SHA-256 de cada archivo del run record y del
 * baseline.json usado (`baselineSha256`). Falta o distinto → FAIL.
 */
export function evaluateIntegrity({
  runRecord = null,
  inputDirs = [],
  recordPath = null,
  expectedRecordSha256 = '',
} = {}) {
  const errors = [];
  const files = [];
  const index = buildFileIndex(inputDirs);
  if (!isPlainObject(runRecord)) {
    return {
      status: 'FAIL',
      errors: ['run record ausente o inválido (fail-closed)'],
      files,
      recordSha256: null,
      baseline: null,
    };
  }
  if (runRecord.kind !== RUN_RECORD_KIND) {
    errors.push(
      `run record con kind inesperado: ${runRecord.kind ?? '(ausente)'} (se espera ${RUN_RECORD_KIND})`
    );
  }
  let recordSha256 = null;
  const resolvedRecord =
    recordPath && fs.existsSync(path.resolve(recordPath))
      ? path.resolve(recordPath)
      : null;
  if (resolvedRecord) {
    recordSha256 = sha256File(resolvedRecord);
    const expected = normalizeText(expectedRecordSha256).toLowerCase();
    if (expected) {
      if (!SHA256_RE.test(expected)) {
        errors.push(
          `SHA-256 esperado del run record inválido: "${expectedRecordSha256}" (se espera 64 hex)`
        );
      } else if (expected !== recordSha256) {
        errors.push(
          `SHA-256 mismatch del run record: esperado ${expected}, actual ${recordSha256}`
        );
      }
    }
  } else if (expectedRecordSha256) {
    errors.push('run record ausente en disco para verificar SHA-256');
  }

  const fileHashes = runRecord.files;
  if (!isPlainObject(fileHashes) || Object.keys(fileHashes).length === 0) {
    errors.push(
      'run record sin hashes de archivos (files vacío o inválido, fail-closed)'
    );
  } else {
    for (const [name, expectedSha] of Object.entries(fileHashes)) {
      const expected = lower(expectedSha);
      if (!SHA256_RE.test(expected)) {
        errors.push(`hash inválido en run record para ${name}`);
        files.push({ name, status: 'INVALID' });
        continue;
      }
      const abs = index.find(name);
      if (!abs) {
        errors.push(`archivo del run record ausente: ${name}`);
        files.push({ name, status: 'MISSING' });
        continue;
      }
      const actual = sha256File(abs);
      if (actual !== expected) {
        errors.push(
          `SHA-256 mismatch para ${name}: run record ${expected}, actual ${actual}`
        );
        files.push({ name, status: 'MISMATCH', expected, actual });
        continue;
      }
      files.push({ name, status: 'OK', sha256: actual });
    }
  }

  let baseline = null;
  const baselineExpected = normalizeText(runRecord.baselineSha256)
    .toLowerCase()
    .replace(/^sha256:/, '');
  if (baselineExpected) {
    if (!SHA256_RE.test(baselineExpected)) {
      errors.push(
        `baselineSha256 inválido en run record: "${runRecord.baselineSha256}"`
      );
    } else {
      const baselineAbs = index.find('baseline.json');
      if (!baselineAbs) {
        errors.push(
          'baseline.json ausente para verificar baselineSha256 del run record'
        );
      } else {
        const actual = sha256File(baselineAbs);
        if (actual !== baselineExpected) {
          errors.push(
            `SHA-256 de baseline.json mismatch: run record ${baselineExpected}, actual ${actual}`
          );
          baseline = { status: 'MISMATCH', expected: baselineExpected, actual };
        } else {
          baseline = { status: 'OK', sha256: actual, path: baselineAbs };
        }
      }
    }
  } else {
    baseline = { status: 'ABSENT' };
  }

  return {
    status: errors.length > 0 ? 'FAIL' : 'PASS',
    errors,
    files,
    recordSha256,
    baseline,
  };
}

/**
 * Enlace exacto: commit + digest del run record == candidato Stage 10.
 */
export function evaluateLink({
  runRecord = null,
  candidateCommit = '',
  candidateDigest = '',
} = {}) {
  const errors = [];
  if (!isPlainObject(runRecord)) {
    return {
      status: 'FAIL',
      errors: ['run record ausente para el vínculo exacto (fail-closed)'],
      commit: null,
      digest: null,
    };
  }
  const commit = normalizeText(runRecord.commit);
  const digest = normalizeText(runRecord.digest);
  const expectedCommit = normalizeText(candidateCommit);
  const expectedDigest = normalizeText(candidateDigest);
  if (!expectedCommit) {
    errors.push(
      'candidate-commit ausente para el vínculo exacto (fail-closed)'
    );
  } else if (commit !== expectedCommit) {
    errors.push(
      `commit del run record (${commit || '(vacío)'}) != candidato (${expectedCommit}) — FAIL`
    );
  }
  if (!expectedDigest) {
    errors.push(
      'candidate-digest ausente para el vínculo exacto (fail-closed)'
    );
  } else if (digest !== expectedDigest) {
    errors.push(
      `digest del run record (${digest || '(vacío)'}) != candidato (${expectedDigest}) — FAIL`
    );
  }
  return {
    status: errors.length > 0 ? 'FAIL' : 'PASS',
    errors,
    commit: commit || null,
    digest: digest || null,
  };
}

function sectionStatusFrom(value) {
  if (typeof value === 'string') return value.trim().toUpperCase();
  if (isPlainObject(value) && typeof value.status === 'string') {
    return value.status.trim().toUpperCase();
  }
  return '';
}

/**
 * Veredicto de performance: FAIL en load/spike/unexpected429 → FAIL.
 * WARN-ONLY se respeta según el modo configurado (`blocking` lo escala a
 * FAIL; `auto` lo acepta si el propio veredicto lo marcó `warnOnly`).
 */
export function evaluateVerdict({
  perfVerdict = null,
  runRecord = null,
  mode = 'auto',
} = {}) {
  const errors = [];
  if (!VALID_MODES.includes(mode)) {
    errors.push(
      `modo inválido: "${mode}" (se espera ${VALID_MODES.join(' | ')}, fail-closed)`
    );
  }
  const recordVerdict = isPlainObject(runRecord)
    ? normalizeText(runRecord.verdict ?? runRecord.verdictStatus).toUpperCase()
    : '';
  if (recordVerdict === 'FAIL') {
    errors.push('verdict del run record es FAIL — FAIL');
  }

  let sections = {};
  let warnOnlyFlag = false;
  let overall = '';
  if (isPlainObject(perfVerdict)) {
    if (perfVerdict.kind !== undefined && perfVerdict.kind !== VERDICT_KIND) {
      errors.push(
        `perf-verdict con kind inesperado: ${perfVerdict.kind ?? '(ausente)'} (se espera ${VERDICT_KIND})`
      );
    }
    overall = normalizeText(
      perfVerdict.status ?? perfVerdict.verdict
    ).toUpperCase();
    warnOnlyFlag = perfVerdict.warnOnly === true || overall === 'WARN-ONLY';
    if (isPlainObject(perfVerdict.sections)) {
      for (const [name, value] of Object.entries(perfVerdict.sections)) {
        sections[name] = sectionStatusFrom(value);
      }
    } else if (isPlainObject(perfVerdict.perfVerdict?.sections)) {
      for (const [name, value] of Object.entries(
        perfVerdict.perfVerdict.sections
      )) {
        sections[name] = sectionStatusFrom(value);
      }
    }
  } else if (isPlainObject(runRecord?.perfVerdict)) {
    const embedded = runRecord.perfVerdict;
    overall = normalizeText(embedded.verdict).toUpperCase();
    warnOnlyFlag = overall === 'WARN-ONLY';
    if (isPlainObject(embedded.sections)) {
      for (const [name, value] of Object.entries(embedded.sections)) {
        sections[name] = sectionStatusFrom(value);
      }
    }
  } else {
    errors.push(
      'perf-verdict.json ausente o inválido (ni archivo ni sections en el run record, fail-closed)'
    );
  }

  const sectionStates = {};
  for (const name of BLOCKING_SECTIONS) {
    const status = sections[name] ?? '';
    sectionStates[name] = status || 'MISSING';
    if (!status) {
      errors.push(
        `sección bloqueante "${name}" ausente en perf-verdict (fail-closed)`
      );
      continue;
    }
    if (status === 'FAIL') {
      errors.push(`perf-verdict sección ${name}: FAIL — FAIL`);
      continue;
    }
    if (status === 'WARN-ONLY') {
      if (mode === 'blocking') {
        errors.push(
          `perf-verdict sección ${name}: WARN-ONLY en modo blocking — FAIL`
        );
      } else if (mode === 'auto' && !warnOnlyFlag) {
        errors.push(
          `perf-verdict sección ${name}: WARN-ONLY sin ratchet declarado (warnOnly=false) — FAIL`
        );
      }
    }
  }
  if (overall === 'FAIL') {
    errors.push('perf-verdict overall: FAIL — FAIL');
  } else if (overall === 'WARN-ONLY' && mode === 'blocking') {
    errors.push('perf-verdict overall WARN-ONLY en modo blocking — FAIL');
  }

  return {
    status: errors.length > 0 ? 'FAIL' : 'PASS',
    errors,
    mode,
    overall: overall || null,
    warnOnly: warnOnlyFlag,
    sections: sectionStates,
  };
}

/**
 * Baseline no aflojado: thresholds del baseline del run record contra el de
 * `main`. Un threshold mayor (más laxo) → FAIL; ausente → FAIL.
 */
export function evaluateBaseline({
  candidateBaseline = null,
  candidateBaselinePath = null,
  mainBaseline = null,
  runRecord = null,
} = {}) {
  const errors = [];
  let candidateSha256 = null;
  if (
    candidateBaselinePath &&
    fs.existsSync(path.resolve(candidateBaselinePath))
  ) {
    candidateSha256 = sha256File(candidateBaselinePath);
  }
  const recordBaselineSha = lower(runRecord?.baselineSha256).replace(
    /^sha256:/,
    ''
  );
  if (
    recordBaselineSha &&
    SHA256_RE.test(recordBaselineSha) &&
    candidateSha256 &&
    recordBaselineSha !== candidateSha256
  ) {
    errors.push(
      `baseline.json del run record != baselineSha256 del run record (${recordBaselineSha} != ${candidateSha256}) — FAIL`
    );
  }
  if (!isPlainObject(mainBaseline) || !isPlainObject(mainBaseline.thresholds)) {
    return {
      status: 'FAIL',
      errors: [
        ...errors,
        'baseline.json de main ausente o inválido (thresholds requeridos, fail-closed)',
      ],
      main: null,
      candidate: null,
      loosened: [],
      candidateSha256,
    };
  }
  const mainP95 = toNumber(mainBaseline.thresholds.p95Ms);
  const mainError = toNumber(mainBaseline.thresholds.errorRate);
  if (mainP95 === null || mainError === null) {
    errors.push(
      'baseline.json de main sin thresholds numéricos (p95Ms y errorRate requeridos)'
    );
  }
  if (!isPlainObject(candidateBaseline)) {
    return {
      status: 'FAIL',
      errors: [
        ...errors,
        'baseline.json del run record ausente o inválido (fail-closed)',
      ],
      main: { p95Ms: mainP95, errorRate: mainError },
      candidate: null,
      loosened: [],
      candidateSha256,
    };
  }
  if (
    candidateBaseline.kind !== undefined &&
    candidateBaseline.kind !== 'stage8-performance-baseline'
  ) {
    errors.push(
      `baseline con kind inesperado: ${candidateBaseline.kind ?? '(ausente)'} (se espera stage8-performance-baseline)`
    );
  }
  const candThresholds = isPlainObject(candidateBaseline.thresholds)
    ? candidateBaseline.thresholds
    : {};
  const candP95 = toNumber(candThresholds.p95Ms);
  const candError = toNumber(candThresholds.errorRate);
  const loosened = [];
  if (candP95 === null) {
    errors.push(
      'baseline del run record sin threshold p95Ms numérico (fail-closed)'
    );
  } else if (mainP95 !== null && candP95 > mainP95) {
    loosened.push({ metric: 'p95Ms', main: mainP95, candidate: candP95 });
    errors.push(`baseline aflojado: p95Ms ${candP95} > main ${mainP95} — FAIL`);
  }
  if (candError === null) {
    errors.push(
      'baseline del run record sin threshold errorRate numérico (fail-closed)'
    );
  } else if (mainError !== null && candError > mainError) {
    loosened.push({
      metric: 'errorRate',
      main: mainError,
      candidate: candError,
    });
    errors.push(
      `baseline aflojado: errorRate ${candError} > main ${mainError} — FAIL`
    );
  }
  return {
    status: errors.length > 0 ? 'FAIL' : 'PASS',
    errors,
    main: { p95Ms: mainP95, errorRate: mainError },
    candidate: { p95Ms: candP95, errorRate: candError },
    loosened,
    candidateSha256,
  };
}

/**
 * Soak reciente: última corrida de soak exitosa (run record tipo soak), misma
 * línea de versión y edad <= maxAgeDays. Ausente/vencido → FAIL.
 */
export function evaluateSoak({
  soakRecord = null,
  soakErrors = [],
  soakSource = null,
  versionLine = '',
  today = todayFrom(),
  maxAgeDays = DEFAULT_SOAK_MAX_AGE_DAYS,
} = {}) {
  const day = todayFrom(today);
  const errors = [...(Array.isArray(soakErrors) ? soakErrors : [])];
  const maxDays =
    parsePositiveInt(maxAgeDays, DEFAULT_SOAK_MAX_AGE_DAYS) ?? null;
  if (maxDays === null) {
    errors.push(
      `soak-max-age-days inválido: "${maxAgeDays}" (entero > 0, fail-closed)`
    );
  }
  const expectedLine = normalizeText(versionLine);
  if (!expectedLine) {
    errors.push(
      'version-line ausente para verificar la línea de versión del soak (fail-closed)'
    );
  }
  if (!isPlainObject(soakRecord)) {
    return {
      status: 'FAIL',
      errors: [...errors, 'soak record ausente o inválido (fail-closed)'],
      type: null,
      verdict: null,
      versionLine: null,
      date: null,
      ageDays: null,
      maxAgeDays: maxDays,
      source: soakSource ?? null,
    };
  }
  if (soakRecord.kind !== undefined && soakRecord.kind !== RUN_RECORD_KIND) {
    errors.push(
      `soak record con kind inesperado: ${soakRecord.kind ?? '(ausente)'} (se espera ${RUN_RECORD_KIND})`
    );
  }
  if (lower(soakRecord.type) !== 'soak') {
    errors.push(
      `soak record con tipo inesperado: ${soakRecord.type ?? '(ausente)'} (se espera soak)`
    );
  }
  const verdict = normalizeText(
    soakRecord.verdict ?? soakRecord.verdictStatus
  ).toUpperCase();
  if (verdict !== 'PASS') {
    errors.push(
      `último soak no fue exitoso: verdict ${verdict || '(ausente)'} (se espera PASS) — FAIL`
    );
  }
  const soakLine = normalizeText(soakRecord.versionLine);
  if (!soakLine) {
    errors.push('soak record sin versionLine (fail-closed)');
  } else if (expectedLine && soakLine !== expectedLine) {
    errors.push(
      `soak de línea de versión ${soakLine} != línea candidata ${expectedLine} — FAIL`
    );
  }
  const soakDate = toDateOnly(soakRecord.date);
  let ageDays = null;
  if (!soakDate) {
    errors.push('soak record con fecha inválida (fail-closed)');
  } else {
    ageDays = Math.round(
      (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${soakDate}T00:00:00Z`)) /
        DAY_MS
    );
    if (ageDays < 0) {
      errors.push(`soak record con fecha futura (${soakDate}) — FAIL`);
    } else if (maxDays !== null && ageDays > maxDays) {
      errors.push(
        `soak vencido: ${ageDays} días > máximo ${maxDays} días (fecha ${soakDate}) — FAIL`
      );
    }
  }
  return {
    status: errors.length > 0 ? 'FAIL' : 'PASS',
    errors,
    type: normalizeText(soakRecord.type) || null,
    verdict: verdict || null,
    versionLine: soakLine || null,
    date: soakDate,
    ageDays,
    maxAgeDays: maxDays,
    source: soakSource ?? null,
  };
}

/**
 * Evalúa el gate completo (fail-closed) y emite el reporte.
 */
export function evaluatePerformanceGate({
  runRecord = null,
  runRecordPath = null,
  runRecordErrors = [],
  expectedRecordSha256 = '',
  inputDirs = [],
  candidateCommit = '',
  candidateDigest = '',
  perfVerdict = null,
  candidateBaseline = null,
  candidateBaselinePath = null,
  mainBaseline = null,
  mode = 'auto',
  soakRecord = null,
  soakErrors = [],
  soakSource = null,
  versionLine = '',
  today = todayFrom(),
  now = new Date(),
  soakMaxAgeDays = DEFAULT_SOAK_MAX_AGE_DAYS,
  artifactSource = null,
} = {}) {
  const day = todayFrom(today);
  const generatedAt = isoFrom(now);
  const failClosedErrors = [
    ...(Array.isArray(runRecordErrors) ? runRecordErrors : []),
  ];

  const integrity = evaluateIntegrity({
    runRecord,
    inputDirs,
    recordPath: runRecordPath,
    expectedRecordSha256,
  });
  const link = evaluateLink({
    runRecord,
    candidateCommit,
    candidateDigest,
  });
  const verdict = evaluateVerdict({ perfVerdict, runRecord, mode });
  const baseline = evaluateBaseline({
    candidateBaseline,
    candidateBaselinePath,
    mainBaseline,
    runRecord,
  });
  const soak = evaluateSoak({
    soakRecord,
    soakErrors,
    soakSource,
    versionLine,
    today: day,
    maxAgeDays: soakMaxAgeDays,
  });

  const checks = { integrity, link, verdict, baseline, soak };
  const errors = [...failClosedErrors];
  const seen = new Set(errors);
  for (const check of Object.values(checks)) {
    for (const error of check.errors ?? []) {
      if (!seen.has(error)) {
        seen.add(error);
        errors.push(error);
      }
    }
  }
  const finalVerdict = errors.length > 0 ? 'FAIL' : 'PASS';
  return {
    version: 1,
    kind: REPORT_KIND,
    generatedAt,
    verdict: finalVerdict,
    status: finalVerdict,
    mode,
    checks,
    reference: {
      recordFile: runRecordPath ? path.basename(runRecordPath) : null,
      recordSha256: integrity.recordSha256,
      kind: normalizeText(runRecord?.kind) || RUN_RECORD_KIND,
      type: normalizeText(runRecord?.type) || null,
      commit: normalizeText(runRecord?.commit) || null,
      digest: normalizeText(runRecord?.digest) || null,
      versionLine: normalizeText(runRecord?.versionLine) || null,
      date: toDateOnly(runRecord?.date),
      environment: normalizeText(runRecord?.environment) || null,
      verdict:
        normalizeText(
          runRecord?.verdict ?? runRecord?.verdictStatus
        ).toUpperCase() || null,
      soak: {
        date: soak.date,
        versionLine: soak.versionLine,
        ageDays: soak.ageDays,
        source: soak.source,
      },
      candidate: {
        commit: normalizeText(candidateCommit) || null,
        digest: normalizeText(candidateDigest) || null,
        versionLine: normalizeText(versionLine) || null,
      },
      artifactSource: artifactSource ?? null,
    },
    errors,
  };
}

// ---------------------------------------------------------------------------
// ZIP + GitHub API (artifact ingestion by run-id, token actions:read)
// ---------------------------------------------------------------------------

/**
 * Extrae todas las entradas de archivo de un ZIP de artifact (método stored o
 * deflate). Fail-closed si el ZIP es inválido. Ignora entradas con path
 * traversal (`..`) o absolutas.
 */
export function extractZipEntries(zipBuffer) {
  if (!Buffer.isBuffer(zipBuffer) || zipBuffer.length < 22) {
    throw new Error('artifact no es un ZIP válido (fail-closed)');
  }
  let eocd = -1;
  const min = Math.max(0, zipBuffer.length - 65557);
  for (let i = zipBuffer.length - 22; i >= min; i -= 1) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) {
    throw new Error('ZIP sin End of Central Directory (fail-closed)');
  }
  const entryCount = zipBuffer.readUInt16LE(eocd + 10);
  const centralOffset = zipBuffer.readUInt32LE(eocd + 16);
  const entries = [];
  let offset = centralOffset;
  for (let i = 0; i < entryCount; i += 1) {
    if (
      offset + 46 > zipBuffer.length ||
      zipBuffer.readUInt32LE(offset) !== 0x02014b50
    ) {
      throw new Error('ZIP central directory inválido (fail-closed)');
    }
    const method = zipBuffer.readUInt16LE(offset + 10);
    const compressedSize = zipBuffer.readUInt32LE(offset + 20);
    const nameLen = zipBuffer.readUInt16LE(offset + 28);
    const extraLen = zipBuffer.readUInt16LE(offset + 30);
    const commentLen = zipBuffer.readUInt16LE(offset + 32);
    const localOffset = zipBuffer.readUInt32LE(offset + 42);
    const rawName = zipBuffer
      .subarray(offset + 46, offset + 46 + nameLen)
      .toString('utf8')
      .replace(/\\/g, '/');
    const isDirectory = rawName.endsWith('/');
    const safeName = rawName
      .split('/')
      .filter((part) => part && part !== '.' && part !== '..')
      .join('/');
    if (!isDirectory && safeName) {
      if (
        localOffset + 30 > zipBuffer.length ||
        zipBuffer.readUInt32LE(localOffset) !== 0x04034b50
      ) {
        throw new Error('ZIP local header inválido (fail-closed)');
      }
      const localNameLen = zipBuffer.readUInt16LE(localOffset + 26);
      const localExtraLen = zipBuffer.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      const compressed = zipBuffer.subarray(
        dataStart,
        dataStart + compressedSize
      );
      let data;
      if (method === 0) data = Buffer.from(compressed);
      else if (method === 8) data = zlib.inflateRawSync(compressed);
      else {
        throw new Error(
          `ZIP con método de compresión no soportado: ${method} (fail-closed)`
        );
      }
      entries.push({ name: safeName, data });
    }
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function githubHeaders(token, userAgent) {
  return {
    Authorization: `Bearer ${normalizeText(token)}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': userAgent,
  };
}

function requireGithubArgs({ repository, token, runId }) {
  if (!normalizeText(token)) {
    throw new Error(
      'token de GitHub ausente: se requiere actions:read (fail-closed)'
    );
  }
  if (!/^[^/\s]+\/[^/\s]+$/.test(normalizeText(repository))) {
    throw new Error('repositorio inválido: se espera owner/repo');
  }
  if (runId !== undefined && !/^\d+$/.test(String(runId).trim())) {
    throw new Error('run-id inválido (se espera numérico)');
  }
}

/**
 * Descarga un artifact por run-id (token actions:read), verifica su digest si
 * GitHub lo informa y extrae sus archivos en `outDir`.
 * Artifact expirado → error "artifact expired" (fail-closed).
 */
export async function fetchArtifactByRunId({
  repository = '',
  runId = '',
  artifactName = 'evidence-performance-load-gate',
  token = '',
  fetchImpl = globalThis.fetch,
  apiBase = 'https://api.github.com',
  outDir = null,
} = {}) {
  requireGithubArgs({ repository, token, runId });
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch no disponible en este runtime');
  }
  const headers = githubHeaders(token, 'stage9-performance-verification');
  const repo = normalizeText(repository);
  const runsId = String(runId).trim();
  const listResponse = await fetchImpl(
    `${apiBase}/repos/${repo}/actions/runs/${runsId}/artifacts?per_page=100`,
    { headers }
  );
  if (!listResponse.ok) {
    throw new Error(
      `GitHub API list artifacts HTTP ${listResponse.status}: artifact expired o run ausente (fail-closed)`
    );
  }
  const payload = await listResponse.json();
  const artifacts = Array.isArray(payload?.artifacts) ? payload.artifacts : [];
  const wanted =
    normalizeText(artifactName) || 'evidence-performance-load-gate';
  const matches = (name) => {
    const clean = normalizeText(name);
    return clean === wanted || clean === `${wanted}-${runsId}`;
  };
  const artifact =
    artifacts.find((item) => matches(item?.name)) ??
    artifacts.find((item) =>
      normalizeText(item?.name).startsWith(`${wanted}-`)
    );
  if (!artifact) {
    throw new Error(
      `artifact "${wanted}" no encontrado en el run ${runsId}: artifact expired o ausente (fail-closed)`
    );
  }
  if (artifact.expired === true) {
    throw new Error(
      `artifact "${artifact.name}" expirado: artifact expired (fail-closed)`
    );
  }
  const archiveUrl = normalizeText(artifact.archive_download_url);
  if (!archiveUrl) {
    throw new Error(
      'artifact sin archive_download_url: artifact expired (fail-closed)'
    );
  }
  const archiveResponse = await fetchImpl(archiveUrl, { headers });
  if (!archiveResponse.ok) {
    throw new Error(
      `descarga de artifact HTTP ${archiveResponse.status}: artifact expired (fail-closed)`
    );
  }
  const buffer = Buffer.from(await archiveResponse.arrayBuffer());
  const archiveSha256 = sha256Buffer(buffer);
  const declared = normalizeText(artifact.digest)
    .replace(/^sha256:/i, '')
    .toLowerCase();
  if (declared && SHA256_RE.test(declared) && declared !== archiveSha256) {
    throw new Error(
      `digest del artifact mismatch: esperado ${declared}, actual ${archiveSha256} (fail-closed)`
    );
  }
  const entries = extractZipEntries(buffer);
  if (entries.length === 0) {
    throw new Error('artifact ZIP sin archivos (fail-closed)');
  }
  let targetDir = outDir;
  if (targetDir) {
    targetDir = path.resolve(targetDir);
    fs.mkdirSync(targetDir, { recursive: true });
    for (const entry of entries) {
      const dest = path.join(targetDir, entry.name);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, entry.data);
    }
  }
  return {
    artifact: {
      id: artifact.id ?? null,
      name: normalizeText(artifact.name) || null,
      sizeInBytes: artifact.size_in_bytes ?? buffer.length,
      digest: normalizeText(artifact.digest) || null,
      expired: Boolean(artifact.expired),
      createdAt: normalizeText(artifact.created_at) || null,
    },
    archiveSha256,
    entries: entries.map((entry) => entry.name),
    dir: targetDir,
  };
}

/**
 * Obtiene el último soak exitoso desde GitHub Actions: busca el run exitoso
 * más reciente de `workflowFile`, descarga `evidence-performance-soak-<id>` y
 * lee `perf-run-record.json`. Sin token → error. Artifact expirado → error
 * "artifact expired" (prueba los siguientes runs exitosos recientes).
 */
export async function fetchLatestSoakRunRecord({
  repository = '',
  token = '',
  workflowFile = 'stage8-soak.yml',
  fetchImpl = globalThis.fetch,
  apiBase = 'https://api.github.com',
  maxRuns = 5,
} = {}) {
  requireGithubArgs({ repository, token });
  if (typeof fetchImpl !== 'function') {
    throw new Error('fetch no disponible en este runtime');
  }
  const headers = githubHeaders(token, 'stage9-performance-verification');
  const repo = normalizeText(repository);
  const workflow = normalizeText(workflowFile) || 'stage8-soak.yml';
  const runsResponse = await fetchImpl(
    `${apiBase}/repos/${repo}/actions/workflows/${encodeURIComponent(workflow)}/runs?status=success&per_page=${Math.max(1, Number(maxRuns) || 5)}`,
    { headers }
  );
  if (!runsResponse.ok) {
    throw new Error(
      `GitHub API list workflow runs HTTP ${runsResponse.status}: soak no disponible (fail-closed)`
    );
  }
  const runsPayload = await runsResponse.json();
  const runs = Array.isArray(runsPayload?.workflow_runs)
    ? runsPayload.workflow_runs
    : [];
  if (runs.length === 0) {
    throw new Error(
      'sin corridas exitosas de soak (stage8-soak.yml) — soak ausente (fail-closed)'
    );
  }
  const reasons = [];
  for (const run of runs.slice(0, Math.max(1, Number(maxRuns) || 5))) {
    const runId = run?.id;
    if (!/^\d+$/.test(String(runId ?? ''))) continue;
    const listResponse = await fetchImpl(
      `${apiBase}/repos/${repo}/actions/runs/${runId}/artifacts?per_page=100`,
      { headers }
    );
    if (!listResponse.ok) {
      reasons.push(
        `run ${runId}: GitHub API HTTP ${listResponse.status}: artifact expired (fail-closed)`
      );
      continue;
    }
    const listPayload = await listResponse.json();
    const artifacts = Array.isArray(listPayload?.artifacts)
      ? listPayload.artifacts
      : [];
    const artifact =
      artifacts.find((item) =>
        normalizeText(item?.name).startsWith('evidence-performance-soak-')
      ) ??
      artifacts.find((item) =>
        normalizeText(item?.name).includes('performance-soak')
      );
    if (!artifact) {
      reasons.push(
        `run ${runId}: artifact de soak no encontrado (artifact expired o ausente)`
      );
      continue;
    }
    if (artifact.expired === true) {
      reasons.push(
        `run ${runId}: artifact "${artifact.name}" expirado: artifact expired`
      );
      continue;
    }
    const archiveUrl = normalizeText(artifact.archive_download_url);
    if (!archiveUrl) {
      reasons.push(
        `run ${runId}: artifact sin archive_download_url (artifact expired)`
      );
      continue;
    }
    const archiveResponse = await fetchImpl(archiveUrl, { headers });
    if (!archiveResponse.ok) {
      reasons.push(
        `run ${runId}: descarga de artifact HTTP ${archiveResponse.status}: artifact expired`
      );
      continue;
    }
    const buffer = Buffer.from(await archiveResponse.arrayBuffer());
    const archiveSha256 = sha256Buffer(buffer);
    const declared = normalizeText(artifact.digest)
      .replace(/^sha256:/i, '')
      .toLowerCase();
    if (declared && SHA256_RE.test(declared) && declared !== archiveSha256) {
      throw new Error(
        `digest del artifact de soak mismatch: esperado ${declared}, actual ${archiveSha256} (fail-closed)`
      );
    }
    const entries = extractZipEntries(buffer);
    const recordEntry =
      entries.find(
        (entry) => path.basename(entry.name) === 'perf-run-record.json'
      ) ?? null;
    if (!recordEntry) {
      reasons.push(
        `run ${runId}: perf-run-record.json no encontrado en el artifact de soak`
      );
      continue;
    }
    const record = JSON.parse(recordEntry.data.toString('utf8'));
    return {
      record,
      source: {
        mode: 'github-api',
        workflow: workflow,
        runId: String(runId),
      },
      artifact: {
        id: artifact.id ?? null,
        name: normalizeText(artifact.name) || null,
        digest: normalizeText(artifact.digest) || null,
        archiveSha256,
      },
    };
  }
  throw new Error(
    `soak reciente no disponible: ${reasons.length > 0 ? reasons.join('; ') : 'sin artifacts de soak'} (fail-closed)`
  );
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value !== undefined && !value.startsWith('--')) {
      if (key === 'input') {
        args.input = [...(args.input ?? []), value];
      } else {
        args[key] = value;
      }
      i += 1;
    } else {
      args[key] = 'true';
    }
  }
  return args;
}

function writeGithubOutput(values) {
  const outputPath = process.env.GITHUB_OUTPUT || '';
  if (!outputPath) return;
  const lines = Object.entries(values)
    .map(
      ([key, value]) => `${key}=${String(value ?? '').replace(/[\r\n]+/g, ' ')}`
    )
    .join('\n');
  fs.appendFileSync(outputPath, `${lines}\n`);
}

function resolveVersionLine(explicit) {
  const given = normalizeText(explicit);
  if (given) return given;
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.resolve('package.json'), 'utf8')
    );
    const version = normalizeText(pkg?.version);
    const match = /^(\d+)\.(\d+)/.exec(version);
    if (match) return `${match[1]}.${match[2]}`;
  } catch {
    // sin package.json legible: fail-closed más abajo
  }
  return '';
}

function readJsonInput(filePath) {
  if (!filePath) return { doc: null, error: null };
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    return { doc: null, error: `archivo ausente: ${filePath}` };
  }
  try {
    return { doc: JSON.parse(fs.readFileSync(resolved, 'utf8')), error: null };
  } catch (error) {
    return {
      doc: null,
      error: `JSON inválido en ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

async function runCli(argv) {
  const args = parseArgs(argv);
  const outPath = path.resolve(
    args.out || 'stage9-reports/performance-verification.json'
  );
  const inputDirs = (args.input ?? []).map((dir) => path.resolve(dir));
  const runRecordErrors = [];
  let artifactSource = null;

  if (args['artifact-run-id']) {
    try {
      const fetched = await fetchArtifactByRunId({
        repository:
          args['github-repository'] || process.env.GITHUB_REPOSITORY || '',
        runId: args['artifact-run-id'],
        artifactName: args['artifact-name'] || 'evidence-performance-load-gate',
        token: args['github-token'] || process.env.GITHUB_TOKEN || '',
        apiBase:
          args['github-api-base'] || process.env.GITHUB_API_URL || undefined,
        outDir: path.resolve(
          args['artifact-out'] || 'stage9-evidence/performance'
        ),
      });
      if (fetched.dir) inputDirs.push(fetched.dir);
      artifactSource = {
        mode: 'artifact-run-id',
        runId: String(args['artifact-run-id']),
        artifactId: fetched.artifact.id,
        artifactName: fetched.artifact.name,
        artifactDigest: fetched.artifact.digest,
        archiveSha256: fetched.archiveSha256,
        entries: fetched.entries,
      };
    } catch (error) {
      runRecordErrors.push(
        `ingestión de artifact por run-id falló: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  const index = buildFileIndex(inputDirs);
  const runRecordPath = args['run-record']
    ? path.resolve(args['run-record'])
    : index.find('perf-run-record.json');
  let runRecord = null;
  if (!runRecordPath || !fs.existsSync(runRecordPath)) {
    runRecordErrors.push(
      `artifact expired o run record ausente: ${args['run-record'] || 'perf-run-record.json'} (fail-closed)`
    );
  } else {
    const read = readJsonInput(runRecordPath);
    if (read.error) {
      runRecordErrors.push(`perf-run-record.json inválido: ${read.error}`);
    } else {
      runRecord = read.doc;
    }
  }

  const perfVerdictPath = args['perf-verdict']
    ? path.resolve(args['perf-verdict'])
    : index.find('perf-verdict.json');
  let perfVerdict = null;
  if (perfVerdictPath && fs.existsSync(perfVerdictPath)) {
    const read = readJsonInput(perfVerdictPath);
    if (read.error) runRecordErrors.push(read.error);
    else perfVerdict = read.doc;
  }

  const candidateBaselinePath = args['candidate-baseline']
    ? path.resolve(args['candidate-baseline'])
    : index.find('baseline.json');
  let candidateBaseline = null;
  if (candidateBaselinePath && fs.existsSync(candidateBaselinePath)) {
    const read = readJsonInput(candidateBaselinePath);
    if (read.error) runRecordErrors.push(read.error);
    else candidateBaseline = read.doc;
  }

  const mainBaselinePath = path.resolve(
    args['main-baseline'] || DEFAULT_BASELINE_PATH
  );
  let mainBaseline = null;
  {
    const read = readJsonInput(mainBaselinePath);
    if (read.error) {
      runRecordErrors.push(`baseline de main inválido: ${read.error}`);
    } else {
      mainBaseline = read.doc;
    }
  }

  const versionLine = resolveVersionLine(args['version-line']);

  const soakErrors = [];
  let soakRecord = null;
  let soakSource = null;
  if (args['soak-record']) {
    const read = readJsonInput(args['soak-record']);
    if (read.error) {
      soakErrors.push(`soak record inválido: ${read.error}`);
    } else {
      soakRecord = read.doc;
      soakSource = { mode: 'file', file: args['soak-record'] };
    }
  } else {
    try {
      const fetched = await fetchLatestSoakRunRecord({
        repository:
          args['github-repository'] || process.env.GITHUB_REPOSITORY || '',
        token: args['github-token'] || process.env.GITHUB_TOKEN || '',
        workflowFile: args['soak-workflow'] || 'stage8-soak.yml',
        apiBase:
          args['github-api-base'] || process.env.GITHUB_API_URL || undefined,
        maxRuns: args['soak-max-runs'] ?? 5,
      });
      soakRecord = fetched.record;
      soakSource = { ...fetched.source, artifact: fetched.artifact };
    } catch (error) {
      soakErrors.push(
        `obtención del último soak falló: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  const report = evaluatePerformanceGate({
    runRecord,
    runRecordPath:
      runRecordPath && fs.existsSync(runRecordPath) ? runRecordPath : null,
    runRecordErrors,
    expectedRecordSha256: args['run-record-sha256'] || '',
    inputDirs,
    candidateCommit: args['candidate-commit'] || '',
    candidateDigest: args['candidate-digest'] || '',
    perfVerdict,
    candidateBaseline,
    candidateBaselinePath:
      candidateBaselinePath && fs.existsSync(candidateBaselinePath)
        ? candidateBaselinePath
        : null,
    mainBaseline,
    mode: args.mode || 'auto',
    soakRecord,
    soakErrors,
    soakSource,
    versionLine,
    today: args.today,
    now: args.now,
    soakMaxAgeDays:
      args['soak-max-age-days'] ?? process.env.STAGE9_SOAK_MAX_AGE_DAYS,
    artifactSource,
  });

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
  writeGithubOutput({
    verdict: report.verdict,
    'record-sha256': report.reference.recordSha256 ?? '',
    'report-path': outPath,
  });

  if (report.verdict === 'PASS') {
    console.log(
      `✅ Stage 9 performance verification PASS: run record ${report.reference.commit ?? '(sin commit)'} / ${report.reference.digest ?? '(sin digest)'} → ${outPath}`
    );
    return 0;
  }
  console.error('❌ Stage 9 performance verification FAIL (fail-closed):');
  for (const error of report.errors) console.error(`   ${error}`);
  console.error(`   report=${outPath}`);
  return 1;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  runCli(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((error) => {
      console.error(
        `❌ Stage 9 performance verification error: ${error instanceof Error ? error.message : String(error)}`
      );
      process.exit(1);
    });
}
