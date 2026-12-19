#!/usr/bin/env node

// ============================================================================
// stage9-acceptance-verification.mjs — gate de verificación del Acceptance
// record en Stage 9 (change `cd-stage9-acceptance-verification`).
// ============================================================================
// Verifica el record producido en Stage 7 SIN ejecutar ni repetir UAT:
//   1. Disponibilidad (fail-closed): artifact/record/manifiesto descargables;
//      si expiró o falta → FAIL con razón "artifact expired".
//   2. Integridad: recalcula SHA-256 de cada archivo del manifiesto
//      (`stage7-evidence-manifest`) y exige que `acceptance-record.json` esté
//      cubierto. Falta o distinto → FAIL.
//   3. Enlace exacto: manifest.commitSha == --candidate-commit y
//      manifest.imageDigest == --candidate-digest. Difiere → FAIL.
//   4. Vigencia: edad máxima del record (default 30 d; `--max-age-days` o
//      `STAGE9_RECORD_MAX_AGE_DAYS`). Un commit/digest nuevo invalida el record
//      (enlace exacto). Vencido → FAIL.
//   5. Completitud: checklist firmado, aprobador nombrado, criterios con IDs
//      de requisito del PRD definidos ANTES (`criteriaDefinedAt` <=
//      `approvedAt`), sin pendientes. Falta cualquiera → FAIL.
//   6. Waivers: registro de Stage 7 read-only; waiver vencido → FAIL
//      (registro ausente/inválido → FAIL fail-closed).
//   7. SoD: si aprobador == autor debe existir excepción registrada
//      (owner, deadline, reason). Falta → FAIL.
//   8. Rechazo: record "rejected" se conserva y bloquea → FAIL.
//   9. Hotfix: el gate no se salta; exige aprobación de emergencia nombrada y
//      post-revisión ≤5 días hábiles (diseño propio, configurable). Vencida
//      sin completar ni waiver time-boxed vigente → FAIL.
// Emite veredicto PASS/FAIL + referencia al record (`--out`). Exit 0 PASS,
// 1 FAIL, 2 error de uso.
// ============================================================================

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_MAX_AGE_DAYS = 30;
export const HOTFIX_POST_REVIEW_BUSINESS_DAYS = 5;

const REQUIREMENT_ID_RE = /^RN-[A-Z0-9-]+$/;
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const SHA256_RE = /^[0-9a-f]{64}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function readJsonSafe(file) {
  try {
    return JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  } catch {
    return null;
  }
}

export function sha256File(filePath) {
  return crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.resolve(filePath)))
    .digest('hex');
}

function isValidIso(value) {
  return (
    typeof value === 'string' &&
    value.trim() !== '' &&
    !Number.isNaN(Date.parse(value))
  );
}

function isValidDateOnly(value) {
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
  if (isValidDateOnly(trimmed)) return trimmed;
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) return null;
  return new Date(parsed).toISOString().slice(0, 10);
}

function todayDateOnly(today) {
  if (typeof today === 'string' && today.trim() !== '') {
    const normalized = toDateOnly(today);
    if (normalized) return normalized;
  }
  return new Date().toISOString().slice(0, 10);
}

function sameActor(a, b) {
  const left = normalizeText(a).toLowerCase();
  const right = normalizeText(b).toLowerCase();
  return left !== '' && left === right;
}

/**
 * Suma `days` días hábiles (lunes-viernes) a una fecha `YYYY-MM-DD`.
 * 5 días hábiles es diseño propio (§71.5), configurable por CLI.
 */
export function addBusinessDays(dateOnly, days) {
  if (!isValidDateOnly(dateOnly)) return null;
  const cursor = new Date(`${dateOnly}T00:00:00.000Z`);
  let remaining = Math.max(0, Math.round(Number(days)));
  if (!Number.isFinite(remaining)) return null;
  while (remaining > 0) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) remaining -= 1;
  }
  return cursor.toISOString().slice(0, 10);
}

/**
 * Verifica la integridad SHA-256 de cada archivo del manifiesto y exige que
 * el acceptance record esté cubierto por el manifiesto.
 */
export function verifyEvidenceManifest({
  manifest,
  manifestPath = null,
  recordPath = null,
} = {}) {
  const errors = [];
  const files = [];
  if (!manifest || typeof manifest !== 'object') {
    return {
      ok: false,
      errors: ['manifiesto ausente o inválido (fail-closed)'],
      files,
      manifestSha256: null,
    };
  }
  if (manifest.kind !== 'stage7-evidence-manifest') {
    errors.push(
      `manifiesto con kind inesperado: ${manifest.kind ?? '(ausente)'} (se espera stage7-evidence-manifest)`
    );
  }
  const manifestExists =
    manifestPath !== null && fs.existsSync(path.resolve(manifestPath));
  const manifestSha256 = manifestExists ? sha256File(manifestPath) : null;
  if (!manifestSha256) {
    errors.push('manifiesto ausente en disco (fail-closed)');
  }
  const manifestDigestField = manifest.digest ?? manifest.sha256 ?? null;
  if (
    manifestDigestField &&
    manifestSha256 &&
    manifestDigestField !== manifestSha256
  ) {
    errors.push(
      `digest del manifiesto mismatch: esperado ${manifestDigestField}, actual ${manifestSha256}`
    );
  }
  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    errors.push('manifiesto sin files (fail-closed)');
    return { ok: false, errors, files, manifestSha256 };
  }

  const manifestDir = manifestPath
    ? path.dirname(path.resolve(manifestPath))
    : process.cwd();
  const recordDir = recordPath
    ? path.dirname(path.resolve(recordPath))
    : manifestDir;
  const baseDirs = [...new Set([manifestDir, recordDir])];
  const recordBase = recordPath
    ? path.basename(path.resolve(recordPath))
    : 'acceptance-record.json';
  let recordCovered = false;

  for (const file of manifest.files) {
    const relPath = normalizeText(file?.path);
    const expected = normalizeText(file?.sha256).toLowerCase();
    if (!relPath || !SHA256_RE.test(expected)) {
      errors.push(
        `entrada del manifiesto inválida: ${relPath || '(sin path)'} (sha256 requerido)`
      );
      continue;
    }
    if (path.basename(relPath) === recordBase) recordCovered = true;
    let resolved = null;
    for (const dir of baseDirs) {
      const candidate = path.resolve(dir, relPath);
      if (fs.existsSync(candidate)) {
        resolved = candidate;
        break;
      }
    }
    if (!resolved) {
      errors.push(`archivo de evidencia ausente: ${relPath}`);
      files.push({ path: relPath, expected, actual: null, ok: false });
      continue;
    }
    const actual = sha256File(resolved);
    const ok = actual === expected;
    if (!ok) {
      errors.push(
        `SHA-256 mismatch para ${relPath}: esperado ${expected}, actual ${actual}`
      );
    }
    files.push({ path: relPath, expected, actual, ok });
  }
  if (!recordCovered) {
    errors.push(`${recordBase} no incluido en el manifiesto (fail-closed)`);
  }
  return { ok: errors.length === 0, errors, files, manifestSha256 };
}

/**
 * Revisa el registro de waivers de Stage 7 (read-only): cualquier waiver
 * vencido bloquea. Registro ausente/inválido → fail-closed.
 */
export function evaluateWaivers(waiversDoc, { today } = {}) {
  const todayStr = todayDateOnly(today);
  if (!waiversDoc || typeof waiversDoc !== 'object') {
    return {
      ok: false,
      expired: [],
      errors: ['registro de waivers ausente (fail-closed)'],
    };
  }
  const entries = Array.isArray(waiversDoc)
    ? waiversDoc
    : Array.isArray(waiversDoc.entries)
      ? waiversDoc.entries
      : Array.isArray(waiversDoc.waivers)
        ? waiversDoc.waivers
        : null;
  if (!entries) {
    return {
      ok: false,
      expired: [],
      errors: ['registro de waivers inválido (sin entries; fail-closed)'],
    };
  }
  const errors = [];
  const expired = [];
  entries.forEach((entry, index) => {
    const label = entry?.id ? `waiver ${entry.id}` : `waiver #${index + 1}`;
    const deadline = entry?.deadline;
    if (!isValidDateOnly(deadline)) {
      errors.push(`${label}: deadline ausente o inválido (YYYY-MM-DD)`);
      return;
    }
    if (deadline < todayStr) {
      expired.push({
        id: entry?.id ?? label,
        deadline,
        owner: normalizeText(entry?.owner),
        type: normalizeText(entry?.type),
      });
      errors.push(`${label} vencido: deadline ${deadline} < ${todayStr}`);
    }
  });
  return { ok: errors.length === 0, expired, errors };
}

/** Completitud: checklist firmado, aprobador, criterios PRD definidos antes, sin pendientes. */
export function evaluateCompleteness(record) {
  if (!record || typeof record !== 'object') {
    return {
      ok: false,
      errors: ['record ausente: completitud no verificable (fail-closed)'],
      criteriaDefinedAt: null,
    };
  }
  const errors = [];
  if (record.complete !== true) errors.push('record.complete no es true');
  if (!Array.isArray(record.missing) || record.missing.length > 0) {
    errors.push('record.missing no está vacío (hay pendientes)');
  }
  const manual = record.manual;
  if (!manual || typeof manual !== 'object') {
    errors.push('falta bloque manual del record');
  } else {
    const approver = normalizeText(manual.approver || manual.approvedBy);
    if (!approver)
      errors.push('aprobador no nombrado (falta approver/approvedBy)');
    if (!normalizeText(manual.approvedBy)) {
      errors.push('checklist no firmado (falta approvedBy)');
    }
    if (!isValidIso(manual.approvedAt)) {
      errors.push('approvedAt inválido o ausente (checklist sin firmar)');
    }
    const checklist = Array.isArray(manual.checklist) ? manual.checklist : [];
    if (checklist.length === 0) errors.push('checklist vacío');
    const unchecked = checklist.filter((item) => item?.checked !== true);
    if (unchecked.length > 0) {
      errors.push(
        `checklist con ítems pendientes/sin marcar: ${unchecked
          .map((item) => item?.id || '(sin id)')
          .join(', ')}`
      );
    }
  }

  const automated = record.automated;
  const requirements = Array.isArray(automated?.requirements)
    ? automated.requirements
    : [];
  if (requirements.length === 0) {
    errors.push('criterios de aceptación ausentes (sin requisitos del PRD)');
  }
  for (const requirement of requirements) {
    const id = normalizeText(requirement?.id);
    if (!id) {
      errors.push('criterio de aceptación sin id');
      continue;
    }
    if (!REQUIREMENT_ID_RE.test(id)) {
      errors.push(`criterio ${id} no es ID de requisito del PRD (RN-xxx)`);
    }
    if (requirement?.pending === true) {
      errors.push(`criterio ${id} pendiente`);
    }
    if (requirement?.covered !== true || requirement?.passed !== true) {
      errors.push(`criterio ${id} no cubierto/passed`);
    }
  }

  const criteriaDefinedAt =
    record.criteriaDefinedAt ??
    automated?.definedAt ??
    automated?.criteriaDefinedAt ??
    record.requirementsDefinedAt ??
    null;
  if (!isValidIso(criteriaDefinedAt)) {
    errors.push(
      'criterios de aceptación sin timestamp de definición previa (criteriaDefinedAt; fail-closed)'
    );
  } else if (
    manual &&
    isValidIso(manual.approvedAt) &&
    Date.parse(criteriaDefinedAt) > Date.parse(manual.approvedAt)
  ) {
    errors.push(
      'criterios de aceptación definidos después de la aprobación (deben definirse ANTES)'
    );
  }

  return {
    ok: errors.length === 0,
    errors,
    criteriaDefinedAt: criteriaDefinedAt ?? null,
  };
}

/** SoD: si aprobador == autor debe existir la excepción registrada. */
export function evaluateSod(record) {
  if (!record || typeof record !== 'object') {
    return {
      ok: false,
      approverIsAuthor: false,
      exception: null,
      errors: ['record ausente: SoD no verificable (fail-closed)'],
    };
  }
  const manual = record.manual ?? {};
  const approver = normalizeText(manual.approver || manual.approvedBy);
  const approverActor = normalizeText(manual.approver_actor);
  const author = normalizeText(record.author);
  const approverIsAuthor =
    sameActor(approver, author) || sameActor(approverActor, author);
  const exception = record.sodException ?? null;
  const errors = [];
  if (approverIsAuthor && !exception) {
    errors.push(
      'aprobador = autor sin excepción SoD registrada (owner, deadline, reason)'
    );
  }
  if (exception) {
    if (typeof exception !== 'object') {
      errors.push('excepción SoD inválida');
    } else {
      for (const field of ['owner', 'deadline', 'reason']) {
        if (!normalizeText(exception[field])) {
          errors.push(`excepción SoD sin campo obligatorio ${field}`);
        }
      }
      if (
        normalizeText(exception.deadline) &&
        !isValidDateOnly(exception.deadline)
      ) {
        errors.push('excepción SoD con deadline inválido (YYYY-MM-DD)');
      }
    }
  }
  return { ok: errors.length === 0, approverIsAuthor, exception, errors };
}

/**
 * Ruta hotfix: el gate no se salta; exige aprobación de emergencia nombrada y
 * post-revisión ≤5 días hábiles (o waiver time-boxed vigente si venció).
 */
export function evaluateHotfix(
  record,
  {
    hotfix = false,
    today,
    postReviewBusinessDays = HOTFIX_POST_REVIEW_BUSINESS_DAYS,
    postReviewCompletedAt = undefined,
    postReviewWaiverDeadline = undefined,
    deployDate = undefined,
  } = {}
) {
  const enabled = Boolean(
    hotfix ||
    record?.hotfix === true ||
    record?.mode === 'hotfix' ||
    record?.hotfix?.enabled === true
  );
  if (!enabled) {
    return {
      enabled: false,
      ok: true,
      errors: [],
      emergencyApprovedBy: null,
      postReviewDue: null,
      postReviewCompleted: null,
      overdue: false,
      waivedUntil: null,
    };
  }
  const errors = [];
  const manual = record?.manual ?? {};
  const emergencyApprovedBy = normalizeText(
    record?.hotfix?.emergencyApprovedBy ??
      record?.emergencyApprovedBy ??
      manual.approver ??
      manual.approvedBy
  );
  if (!emergencyApprovedBy) {
    errors.push(
      'hotfix sin aprobación de emergencia nombrada (emergencyApprovedBy)'
    );
  }
  const baseDate = toDateOnly(
    deployDate ??
      record?.hotfix?.deployedAt ??
      manual.approvedAt ??
      record?.generatedAt
  );
  const businessDays =
    Number.isFinite(Number(postReviewBusinessDays)) &&
    Number(postReviewBusinessDays) > 0
      ? Math.round(Number(postReviewBusinessDays))
      : HOTFIX_POST_REVIEW_BUSINESS_DAYS;
  if (!baseDate) {
    errors.push(
      'hotfix sin fecha base para la post-revisión (deployedAt/approvedAt)'
    );
    return {
      enabled: true,
      ok: false,
      errors,
      emergencyApprovedBy: emergencyApprovedBy || null,
      postReviewDue: null,
      postReviewCompleted: null,
      overdue: true,
      waivedUntil: null,
    };
  }
  const dueDate = addBusinessDays(baseDate, businessDays);
  const completedRaw =
    postReviewCompletedAt ??
    record?.hotfix?.postReview?.completedAt ??
    record?.hotfix?.postReviewCompletedAt ??
    null;
  const completedDate = completedRaw ? toDateOnly(completedRaw) : null;
  if (completedRaw && !completedDate) {
    errors.push('post-revisión con fecha de finalización inválida');
  }
  const todayStr = todayDateOnly(today);
  const lateCompleted = Boolean(completedDate && completedDate > dueDate);
  const overdueWithoutCompletion = Boolean(
    !completedDate && todayStr > dueDate
  );
  const late = lateCompleted || overdueWithoutCompletion;
  let overdue = false;
  let waivedUntil = null;
  if (late) {
    const waiverRaw =
      postReviewWaiverDeadline ??
      record?.hotfix?.postReviewWaiver?.deadline ??
      record?.hotfix?.postReviewWaiverDeadline ??
      null;
    const waiverDate = waiverRaw ? toDateOnly(waiverRaw) : null;
    if (waiverDate && waiverDate >= todayStr) {
      waivedUntil = waiverDate;
    } else {
      overdue = true;
      errors.push(
        `post-revisión vencida: plazo ${dueDate} (${businessDays} días hábiles desde ${baseDate}) incumplido y sin waiver time-boxed vigente`
      );
    }
  }
  return {
    enabled: true,
    ok: errors.length === 0,
    errors,
    emergencyApprovedBy: emergencyApprovedBy || null,
    postReviewBase: baseDate,
    postReviewBusinessDays: businessDays,
    postReviewDue: dueDate,
    postReviewCompleted: completedDate,
    overdue,
    waivedUntil,
  };
}

/**
 * Evalúa el gate completo de verificación del Acceptance record.
 *
 * @param {object} input
 */
export function evaluateAcceptanceVerification({
  record = null,
  manifest = null,
  waivers = null,
  recordPath = null,
  manifestPath = null,
  waiversPath = null,
  candidateCommit = '',
  candidateDigest = '',
  maxAgeDays = DEFAULT_MAX_AGE_DAYS,
  today = undefined,
  hotfix = false,
  postReviewBusinessDays = HOTFIX_POST_REVIEW_BUSINESS_DAYS,
  postReviewCompletedAt = undefined,
  postReviewWaiverDeadline = undefined,
  deployDate = undefined,
  artifactAvailable = true,
  expectedManifestDigest = null,
} = {}) {
  const generatedAt = new Date().toISOString();
  const todayStr = todayDateOnly(today);
  const reasons = [];

  const recordFileExists = recordPath
    ? fs.existsSync(path.resolve(recordPath))
    : record !== null;
  const manifestFileExists = manifestPath
    ? fs.existsSync(path.resolve(manifestPath))
    : manifest !== null;

  // 1. Disponibilidad (fail-closed; sin fallback a la copia duradera)
  const availability = { ok: true, errors: [] };
  if (artifactAvailable === false || !record || !recordFileExists) {
    availability.ok = false;
    availability.errors.push(
      'artifact expired: acceptance-record.json no descargable (fail-closed)'
    );
  }
  if (!manifest || !manifestFileExists) {
    availability.ok = false;
    availability.errors.push(
      'artifact expired: evidence-manifest.json no descargable (fail-closed)'
    );
  }
  reasons.push(...availability.errors);

  // 8. Rechazo (se conserva y bloquea)
  const recordStatus = normalizeText(record?.status).toLowerCase();
  const rejected = recordStatus === 'rejected' || record?.rejected === true;
  const rejection = {
    ok: !rejected,
    status: recordStatus || null,
    rejected,
    recordRetained: true,
  };
  if (rejected) {
    const message = 'record rejected: conservado y bloqueante (fail-closed)';
    rejection.errors = [message];
    reasons.push(message);
  }

  // 2. Integridad SHA-256 vs manifiesto
  let integrity;
  if (manifest && manifestFileExists) {
    integrity = verifyEvidenceManifest({ manifest, manifestPath, recordPath });
    if (
      expectedManifestDigest &&
      integrity.manifestSha256 &&
      expectedManifestDigest !== integrity.manifestSha256
    ) {
      integrity.errors.push(
        `digest del manifiesto distinto del esperado: esperado ${expectedManifestDigest}, actual ${integrity.manifestSha256}`
      );
      integrity.ok = false;
    }
  } else {
    integrity = {
      ok: false,
      errors: ['manifiesto ausente: integridad no verificable (fail-closed)'],
      files: [],
      manifestSha256: null,
    };
  }
  reasons.push(...integrity.errors);

  // 3. Enlace exacto (commit SHA + digest del manifiesto vs candidato)
  const link = {
    ok: true,
    errors: [],
    commit: normalizeText(manifest?.commitSha),
    digest: normalizeText(manifest?.imageDigest),
    expectedCommit: normalizeText(candidateCommit),
    expectedDigest: normalizeText(candidateDigest),
  };
  if (!link.expectedCommit)
    link.errors.push('candidate commit ausente (fail-closed)');
  if (!link.expectedDigest)
    link.errors.push('candidate digest ausente (fail-closed)');
  if (!manifest) {
    link.errors.push(
      'manifiesto ausente: enlace exacto no verificable (fail-closed)'
    );
  } else {
    if (!link.commit) {
      link.errors.push('manifiesto sin commitSha');
    } else if (
      link.expectedCommit &&
      link.commit.toLowerCase() !== link.expectedCommit.toLowerCase()
    ) {
      link.errors.push(
        `commit distinto: record ${link.commit} != candidato ${link.expectedCommit}`
      );
    }
    if (!link.digest) {
      link.errors.push('manifiesto sin imageDigest');
    } else if (link.expectedDigest && link.digest !== link.expectedDigest) {
      link.errors.push(
        `digest distinto: record ${link.digest} != candidato ${link.expectedDigest}`
      );
    }
  }
  link.ok = link.errors.length === 0;
  reasons.push(...link.errors);

  // 4. Vigencia (edad máxima; commit/digest nuevo invalida por enlace exacto)
  const maxAge =
    Number.isFinite(Number(maxAgeDays)) && Number(maxAgeDays) >= 0
      ? Number(maxAgeDays)
      : DEFAULT_MAX_AGE_DAYS;
  const recordDateRaw =
    record?.generatedAt ?? record?.manual?.approvedAt ?? null;
  const validity = {
    ok: true,
    errors: [],
    ageDays: null,
    maxAgeDays: maxAge,
    recordDate: recordDateRaw,
  };
  if (record) {
    if (!isValidIso(recordDateRaw)) {
      validity.ok = false;
      validity.errors.push('fecha del record inválida o ausente (fail-closed)');
    } else {
      const todayMidnight = Date.parse(`${todayStr}T00:00:00.000Z`);
      const ageDays = Math.floor(
        (todayMidnight - Date.parse(recordDateRaw)) / DAY_MS
      );
      validity.ageDays = ageDays;
      if (ageDays > maxAge) {
        validity.ok = false;
        validity.errors.push(
          `record vencido por edad: ${ageDays} días > máximo ${maxAge} días`
        );
      }
    }
  } else {
    validity.ok = false;
    validity.errors.push(
      'record ausente: vigencia no verificable (fail-closed)'
    );
  }
  reasons.push(...validity.errors);

  // 5. Completitud
  const completeness = evaluateCompleteness(record);
  reasons.push(...completeness.errors);

  // 6. Waivers (registro Stage 7, read-only)
  const waiverResult = evaluateWaivers(waivers, { today: todayStr });
  const waiversCheck = {
    ok: waiverResult.ok,
    expired: waiverResult.expired,
    errors: waiverResult.errors,
    path: waiversPath ?? null,
  };
  reasons.push(...waiverResult.errors);

  // 7. SoD
  const sod = evaluateSod(record);
  reasons.push(...sod.errors);

  // 9. Hotfix (reduced checklist + post-review)
  const hotfixResult = evaluateHotfix(record, {
    hotfix,
    today: todayStr,
    postReviewBusinessDays,
    postReviewCompletedAt,
    postReviewWaiverDeadline,
    deployDate,
  });
  reasons.push(...hotfixResult.errors);

  const verdict = reasons.length === 0 ? 'PASS' : 'FAIL';
  const reference = {
    record: recordPath ? path.basename(path.resolve(recordPath)) : null,
    recordPath: recordPath ?? null,
    recordKind: record?.kind ?? null,
    recordVersion: record?.version ?? null,
    recordStatus: recordStatus || null,
    recordRetained: true,
    approvedBy: normalizeText(record?.manual?.approvedBy) || null,
    approvedAt: isValidIso(record?.manual?.approvedAt)
      ? record.manual.approvedAt
      : null,
    manifest: manifestPath ? path.basename(path.resolve(manifestPath)) : null,
    manifestPath: manifestPath ?? null,
    manifestSha256: integrity.manifestSha256 ?? null,
    commit: link.commit || null,
    digest: link.digest || null,
    generatedAt,
  };

  return {
    version: 1,
    kind: 'stage9-acceptance-verification',
    generatedAt,
    verdict,
    status: verdict,
    reasons,
    checks: {
      availability,
      integrity,
      link,
      validity,
      completeness,
      waivers: waiversCheck,
      sod,
      rejection,
      hotfix: hotfixResult,
    },
    reference,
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

function findDefaultWaiverRegister(manifestPath, recordPath) {
  const dirs = [
    manifestPath ? path.dirname(path.resolve(manifestPath)) : null,
    recordPath ? path.dirname(path.resolve(recordPath)) : null,
  ].filter(Boolean);
  for (const dir of dirs) {
    const candidate = path.join(dir, 'waiver-register.json');
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function runCli(argv) {
  const args = parseArgs(argv);
  if (!args.record || !args.manifest) {
    console.error('✖ --record y --manifest son obligatorios');
    return 2;
  }
  const record = readJsonSafe(args.record);
  const manifest = readJsonSafe(args.manifest);
  const waiversPath =
    args.waivers || findDefaultWaiverRegister(args.manifest, args.record);
  const waivers = waiversPath ? readJsonSafe(waiversPath) : null;

  const maxAgeDays =
    args['max-age-days'] !== undefined
      ? Number(args['max-age-days'])
      : process.env.STAGE9_RECORD_MAX_AGE_DAYS !== undefined
        ? Number(process.env.STAGE9_RECORD_MAX_AGE_DAYS)
        : DEFAULT_MAX_AGE_DAYS;

  const result = evaluateAcceptanceVerification({
    record,
    manifest,
    waivers,
    recordPath: args.record,
    manifestPath: args.manifest,
    waiversPath: waiversPath ?? null,
    candidateCommit: args['candidate-commit'] || '',
    candidateDigest: args['candidate-digest'] || '',
    maxAgeDays,
    today: args.today,
    hotfix: args.hotfix === 'true' || process.env.STAGE9_HOTFIX_MODE === 'true',
    postReviewBusinessDays:
      args['post-review-business-days'] !== undefined
        ? Number(args['post-review-business-days'])
        : HOTFIX_POST_REVIEW_BUSINESS_DAYS,
    postReviewCompletedAt: args['post-review-completed-at'],
    postReviewWaiverDeadline: args['post-review-waiver-deadline'],
    deployDate: args['deploy-date'],
    artifactAvailable:
      args['artifact-available'] !== undefined
        ? args['artifact-available'] !== 'false'
        : true,
    expectedManifestDigest: args['expected-manifest-digest'] || null,
  });

  const outPath = path.resolve(
    args.out || 'stage9-acceptance-verification.json'
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(result, null, 2)}\n`);

  console.log(`Stage 9 acceptance verification: ${result.verdict}`);
  if (result.reference.record) {
    console.log(
      `  record=${result.reference.record} status=${result.reference.recordStatus ?? 'n/a'} commit=${result.reference.commit ?? 'n/a'} digest=${result.reference.digest ?? 'n/a'}`
    );
  }
  for (const reason of result.reasons) console.error(`  ✖ ${reason}`);
  return result.verdict === 'PASS' ? 0 : 1;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
