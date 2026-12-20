#!/usr/bin/env node

// ============================================================================
// breach-notification.mjs — Data breach notification (SIC/RNBD, Colombia).
// Change `cd-stage11-data-breach-notification-sic` (BLOCKING compliance;
// reporting/runbook: no merge gate, excluded from Stage 11 aggregators).
// ============================================================================
// Calcula el plazo de 15 dias habiles (deteccion + aviso al equipo responsable)
// con festivos de Colombia (`config/breach-notification.json`) y valida el
// registro de un incidente:
//   - Responsable (controller) y Encargado (processor) reportan por separado
//     (no sustitutivo)
//   - via RNBD si el responsable esta registrado, o formulario SIC si no
//   - jurisdiccion Colombia por defecto; si es otra, exige mapeo al DPA local
//   - notificacion a titulares: decision caso a caso con razonamiento
//
// Uso:
//   node scripts/ci/breach-notification.mjs deadline --detected-at <ISO> \
//     [--notified-at <ISO>] [--jurisdiction CO] [--config ...] [--out ...]
//   node scripts/ci/breach-notification.mjs validate --record <json> \
//     [--now ISO] [--config ...] [--out ...]
//
// Exit: 0 PASS; 1 FAIL (solo validate); 2 uso/lectura/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';

export const REPORT_KIND = 'stage11-breach-notification-sic';
export const DEADLINE_KIND = 'stage11-breach-notification-deadline';
export const DEFAULT_CONFIG_PATH = 'config/breach-notification.json';
export const DEFAULT_OUT_PATH =
  'stage11-reports/data-breach-notification-report.json';
export const DEFAULT_JURISDICTION = 'CO';
export const DATA_SUBJECT_DECISIONS = ['notify', 'not_notify', 'pending'];
export const REPORT_ROUTES = ['rnbd', 'sic_form'];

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
      args[token.slice(2)] = true;
    }
  }
  return args;
}

function parseDate(value) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

export function validateConfig(config) {
  const errors = [];
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return ['config must be an object'];
  }
  if (
    typeof config.defaultJurisdiction !== 'string' ||
    config.defaultJurisdiction.trim() === ''
  ) {
    errors.push('config.defaultJurisdiction is required');
  }
  if (
    !Number.isFinite(config.deadlineBusinessDays) ||
    config.deadlineBusinessDays <= 0
  ) {
    errors.push('config.deadlineBusinessDays must be a positive number');
  }
  if (!config.jurisdictions || typeof config.jurisdictions !== 'object') {
    errors.push('config.jurisdictions must be an object');
  } else if (!config.jurisdictions.CO) {
    errors.push('config.jurisdictions.CO is required (Colombia default)');
  }
  if (!config.holidays || typeof config.holidays !== 'object') {
    errors.push('config.holidays must be an object');
  } else if (!Array.isArray(config.holidays.CO)) {
    errors.push('config.holidays.CO must be an array');
  } else if (
    config.holidays.CO.some((day) => !/^\d{4}-\d{2}-\d{2}$/.test(String(day)))
  ) {
    errors.push('config.holidays.CO entries must use YYYY-MM-DD');
  }
  return errors;
}

// Suma dias habiles (lunes-viernes, sin festivos). El dia siguiente al inicio
// cuenta como primer dia habil; se conserva la hora UTC del inicio.
export function addBusinessDays(start, businessDays, holidays = []) {
  if (!(start instanceof Date) || Number.isNaN(start.getTime())) return null;
  if (!Number.isFinite(businessDays) || businessDays < 0) return null;
  const holidaySet = new Set(holidays.map(String));
  const current = new Date(start.getTime());
  let counted = 0;
  let guard = 0;
  while (counted < businessDays) {
    current.setUTCDate(current.getUTCDate() + 1);
    guard += 1;
    if (guard > 3660) return null;
    const weekday = current.getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    if (holidaySet.has(isoDate(current))) continue;
    counted += 1;
  }
  return current;
}

export function addHours(start, hours) {
  if (!(start instanceof Date) || Number.isNaN(start.getTime())) return null;
  if (!Number.isFinite(hours) || hours < 0) return null;
  return new Date(start.getTime() + hours * 3_600_000);
}

function clockStartFrom(detectedAt, notifiedResponsibleAt) {
  const detected = parseDate(detectedAt);
  const notified = parseDate(notifiedResponsibleAt);
  if (!detected || !notified) return null;
  return detected.getTime() >= notified.getTime() ? detected : notified;
}

export function computeDeadline({
  detectedAt,
  notifiedResponsibleAt,
  jurisdiction = DEFAULT_JURISDICTION,
  config,
  now = new Date(),
} = {}) {
  const errors = [];
  const configErrors = validateConfig(config);
  if (configErrors.length > 0) {
    return { ok: false, errors: configErrors };
  }
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) errors.push('now must be a valid date');
  const detected = parseDate(detectedAt);
  if (!detected) errors.push('detectedAt must be a valid date');
  const notified = parseDate(notifiedResponsibleAt);
  if (!notified) errors.push('notifiedResponsibleAt must be a valid date');
  if (detected && notified && notified.getTime() < detected.getTime()) {
    errors.push('notifiedResponsibleAt cannot be before detectedAt');
  }
  if (detected && detected.getTime() > nowDate.getTime()) {
    errors.push('detectedAt cannot be in the future');
  }
  if (notified && notified.getTime() > nowDate.getTime()) {
    errors.push('notifiedResponsibleAt cannot be in the future');
  }
  if (typeof jurisdiction !== 'string' || jurisdiction.trim() === '') {
    errors.push('jurisdiction must be a non-empty string');
  }
  if (errors.length > 0) {
    return { ok: false, errors };
  }
  const clockStart = clockStartFrom(detectedAt, notifiedResponsibleAt);
  const entry = config.jurisdictions[jurisdiction];
  if (!entry) {
    return {
      ok: true,
      clockStartAt: clockStart.toISOString(),
      jurisdiction,
      mapped: false,
      deadlineAt: null,
      holidaysSkipped: 0,
      errors: [],
      note: `Jurisdiction ${jurisdiction} has no built-in calendar; map to local DPA and record localDpaMapping.`,
    };
  }
  if (Number.isFinite(entry.deadlineBusinessDays)) {
    const holidays = config.holidays?.[jurisdiction] ?? [];
    const deadline = addBusinessDays(
      clockStart,
      entry.deadlineBusinessDays,
      holidays
    );
    if (!deadline) {
      return { ok: false, errors: ['Cannot compute business-day deadline'] };
    }
    let skipped = 0;
    const cursor = new Date(clockStart.getTime());
    const holidaySet = new Set(holidays.map(String));
    while (cursor.getTime() < deadline.getTime()) {
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      if (holidaySet.has(isoDate(cursor))) skipped += 1;
    }
    return {
      ok: true,
      jurisdiction,
      mapped: true,
      clockStartAt: clockStart.toISOString(),
      deadlineAt: deadline.toISOString(),
      deadlineBusinessDays: entry.deadlineBusinessDays,
      holidaysSkipped: skipped,
      errors: [],
    };
  }
  if (Number.isFinite(entry.deadlineHours)) {
    const deadline = addHours(clockStart, entry.deadlineHours);
    return {
      ok: true,
      jurisdiction,
      mapped: true,
      clockStartAt: clockStart.toISOString(),
      deadlineAt: deadline ? deadline.toISOString() : null,
      deadlineHours: entry.deadlineHours,
      errors: [],
    };
  }
  return {
    ok: true,
    jurisdiction,
    mapped: true,
    clockStartAt: clockStart.toISOString(),
    deadlineAt: null,
    errors: [],
    note: entry.mapping ?? null,
  };
}

export function validateBreachRecord({
  record,
  config,
  now = new Date(),
} = {}) {
  const errors = [];
  const checks = {
    jurisdiction: false,
    deadline: false,
    roles: false,
    route: false,
    dataSubject: false,
  };
  const configErrors = validateConfig(config);
  if (configErrors.length > 0) {
    return { verdict: 'FAIL', checks, errors: configErrors };
  }
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return { verdict: 'FAIL', checks, errors: ['now must be a valid date'] };
  }
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return { verdict: 'FAIL', checks, errors: ['record must be an object'] };
  }
  if (
    typeof record.incidentId !== 'string' ||
    record.incidentId.trim() === ''
  ) {
    errors.push('record must have an incidentId');
  }

  const jurisdiction =
    typeof record.jurisdiction === 'string' && record.jurisdiction.trim() !== ''
      ? record.jurisdiction.trim()
      : config.defaultJurisdiction;
  const jurisdictionEntry = config.jurisdictions[jurisdiction];
  if (jurisdictionEntry) {
    checks.jurisdiction = true;
  } else if (
    typeof record.localDpaMapping === 'string' &&
    record.localDpaMapping.trim() !== ''
  ) {
    checks.jurisdiction = true;
  } else {
    errors.push(
      `jurisdiction ${jurisdiction} has no mapping; document localDpaMapping (local DPA)`
    );
  }

  let deadlineAt = null;
  let clockStartAt = null;
  const detected = parseDate(record.detectedAt);
  const notified = parseDate(record.notifiedResponsibleAt);
  if (!detected) errors.push('record detectedAt must be a valid date');
  if (!notified) {
    errors.push('record notifiedResponsibleAt must be a valid date');
  }
  if (detected && detected.getTime() > nowDate.getTime()) {
    errors.push('record detectedAt cannot be in the future');
  }
  if (notified && notified.getTime() > nowDate.getTime()) {
    errors.push('record notifiedResponsibleAt cannot be in the future');
  }
  if (detected && notified && notified.getTime() < detected.getTime()) {
    errors.push('record notifiedResponsibleAt cannot be before detectedAt');
  }
  if (detected && notified) {
    const computed = computeDeadline({
      detectedAt: record.detectedAt,
      notifiedResponsibleAt: record.notifiedResponsibleAt,
      jurisdiction,
      config,
      now: nowDate,
    });
    if (!computed.ok || computed.errors.length > 0) {
      errors.push(...(computed.errors ?? []));
    } else {
      clockStartAt = computed.clockStartAt;
      deadlineAt = computed.deadlineAt;
    }
  }
  const deadlineTime = deadlineAt ? new Date(deadlineAt) : null;
  if (
    deadlineTime &&
    nowDate.getTime() > deadlineTime.getTime() &&
    !errors.length
  ) {
    // Solo se evalua "vencido" mas abajo contra reportes/decisiones.
  }

  // Roles: Responsable (controller) y Encargado (processor) reportan por
  // separado, no sustitutivo.
  const roleReports = [];
  if (
    !record.roles ||
    typeof record.roles !== 'object' ||
    Array.isArray(record.roles)
  ) {
    errors.push('record roles (controller and processor) are required');
  } else {
    for (const role of ['controller', 'processor']) {
      const entry = record.roles[role];
      if (!entry || typeof entry !== 'object') {
        errors.push(
          `role ${role} is required: Responsable and Encargado report independently (non-substitutive)`
        );
        continue;
      }
      if (entry.reports !== true) {
        errors.push(
          `role ${role} must report independently (reports=true): non-substitutive reporting`
        );
        continue;
      }
      const reportedAt = entry.reportedAt;
      if (
        reportedAt === undefined ||
        reportedAt === null ||
        reportedAt === ''
      ) {
        roleReports.push({
          role,
          reported: false,
          reportedAt: null,
          withinDeadline: null,
        });
        if (deadlineTime && nowDate.getTime() > deadlineTime.getTime()) {
          errors.push(
            `role ${role} report overdue: deadline ${deadlineAt} passed`
          );
        }
        continue;
      }
      const reportDate = parseDate(reportedAt);
      if (!reportDate) {
        errors.push(`role ${role} has an invalid reportedAt`);
        continue;
      }
      if (reportDate.getTime() > nowDate.getTime()) {
        errors.push(`role ${role} reportedAt cannot be in the future`);
      }
      if (
        clockStartAt &&
        reportDate.getTime() < new Date(clockStartAt).getTime()
      ) {
        errors.push(`role ${role} reportedAt cannot be before clockStartAt`);
      }
      let withinDeadline = true;
      if (deadlineTime && reportDate.getTime() > deadlineTime.getTime()) {
        errors.push(
          `role ${role} report after deadline (${reportDate.toISOString()} > ${deadlineAt})`
        );
        withinDeadline = false;
      }
      roleReports.push({
        role,
        reported: true,
        reportedAt: reportDate.toISOString(),
        withinDeadline,
      });
    }
  }
  checks.roles =
    roleReports.length === 2 &&
    roleReports.every((r) => (r.reported ? r.withinDeadline : true)) &&
    !errors.some((e) => /role /.test(e));

  // Ruta: RNBD si el responsable esta registrado; si no, formulario SIC.
  if (
    typeof record.route !== 'string' ||
    !REPORT_ROUTES.includes(record.route)
  ) {
    errors.push('record route must be rnbd or sic_form');
  } else if (typeof record.rnbdRegistered !== 'boolean') {
    errors.push('record rnbdRegistered must be a boolean');
  } else if (record.rnbdRegistered && record.route !== 'rnbd') {
    errors.push(
      'RnbdRegistered=true requires route rnbd (registered responsible must use RNBD)'
    );
  } else if (!record.rnbdRegistered && record.route !== 'sic_form') {
    errors.push(
      'RnbdRegistered=false requires route sic_form (not registered in RNBD)'
    );
  } else {
    checks.route = true;
  }

  // Notificacion a titulares: caso a caso, sin plazo legal general; documentar
  // decision y razonamiento.
  const dsn = record.dataSubjectNotification;
  if (!dsn || typeof dsn !== 'object' || Array.isArray(dsn)) {
    errors.push(
      'record dataSubjectNotification is required (case-by-case decision and reasoning)'
    );
  } else {
    if (!DATA_SUBJECT_DECISIONS.includes(dsn.decision)) {
      errors.push(
        `dataSubjectNotification decision must be one of ${DATA_SUBJECT_DECISIONS.join(', ')}`
      );
    }
    if (typeof dsn.reasoning !== 'string' || dsn.reasoning.trim() === '') {
      errors.push(
        'dataSubjectNotification reasoning is required (case-by-case reasoning)'
      );
    }
    if (dsn.decidedAt !== undefined && dsn.decidedAt !== null) {
      const decided = parseDate(dsn.decidedAt);
      if (!decided) {
        errors.push('dataSubjectNotification decidedAt is invalid');
      } else if (decided.getTime() > nowDate.getTime()) {
        errors.push(
          'dataSubjectNotification decidedAt cannot be in the future'
        );
      }
    }
    if (dsn.notifiedAt !== undefined && dsn.notifiedAt !== null) {
      const subjectNotified = parseDate(dsn.notifiedAt);
      if (!subjectNotified) {
        errors.push('dataSubjectNotification notifiedAt is invalid');
      } else if (subjectNotified.getTime() > nowDate.getTime()) {
        errors.push(
          'dataSubjectNotification notifiedAt cannot be in the future'
        );
      }
      if (dsn.decision !== 'notify') {
        errors.push(
          'dataSubjectNotification notifiedAt requires decision notify'
        );
      }
    }
    if (
      dsn.decision === DATA_SUBJECT_DECISIONS[0] &&
      (dsn.notifiedAt === undefined ||
        dsn.notifiedAt === null ||
        dsn.notifiedAt === '')
    ) {
      // Permitido mientras la notificacion este pendiente; se registra como
      // decision case-by-case sin plazo legal general.
    }
    checks.dataSubject =
      DATA_SUBJECT_DECISIONS.includes(dsn.decision) &&
      typeof dsn.reasoning === 'string' &&
      dsn.reasoning.trim() !== '' &&
      !errors.some((e) => /dataSubjectNotification/.test(e));
  }

  checks.deadline =
    errors.length === 0 ||
    !errors.some((e) => /deadline|overdue|clockStartAt/.test(e));
  if (deadlineAt === null && checks.jurisdiction) {
    checks.deadline = 'N/A';
  }
  if (errors.length > 0) {
    checks.deadline = false;
  } else if (deadlineAt === null) {
    checks.deadline = 'N/A';
  } else {
    checks.deadline = true;
  }

  return {
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    checks,
    errors,
    jurisdiction,
    clockStartAt,
    deadlineAt,
    roleReports,
    route: record.route ?? null,
    dataSubjectDecision: dsn?.decision ?? null,
  };
}

function readJson(filePath, label) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read ${label} ${filePath}: ${error.message}`);
  }
}

function writeReport(outPath, report) {
  if (!outPath) return;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
}

function main(argv) {
  const [subcommand, ...rest] = argv;
  const args = parseArgs(rest);
  const configPath = args.config || DEFAULT_CONFIG_PATH;
  const nowDate = args.now ? parseDate(args.now) : new Date();
  if (args.now && !nowDate) {
    console.error(`Invalid --now value: ${args.now}`);
    return 2;
  }
  let config;
  try {
    config = readJson(configPath, 'config');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  if (subcommand === 'deadline') {
    if (!args['detected-at'] || args['detected-at'] === true) {
      console.error(
        'Usage: breach-notification.mjs deadline --detected-at <ISO> [--notified-at <ISO>] [--jurisdiction CO]'
      );
      return 2;
    }
    const jurisdiction = args.jurisdiction || config.defaultJurisdiction;
    const computed = computeDeadline({
      detectedAt: args['detected-at'],
      notifiedResponsibleAt: args['notified-at'] || args['detected-at'],
      jurisdiction,
      config,
      now: nowDate,
    });
    if (!computed.ok || computed.errors.length > 0) {
      console.error(computed.errors.join('; '));
      return 2;
    }
    const report = {
      kind: DEADLINE_KIND,
      generatedAt: nowDate.toISOString(),
      ...computed,
    };
    try {
      writeReport(args.out, report);
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    console.log(
      `Breach notification deadline (${jurisdiction}): ${computed.deadlineAt ?? 'mapped to local DPA'}`
    );
    return 0;
  }
  if (subcommand === 'validate') {
    if (!args.record || args.record === true) {
      console.error('Usage: breach-notification.mjs validate --record <json>');
      return 2;
    }
    let record;
    try {
      record = readJson(args.record, 'record');
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    const result = validateBreachRecord({ record, config, now: nowDate });
    const report = {
      kind: REPORT_KIND,
      generatedAt: nowDate.toISOString(),
      incidentId: record?.incidentId ?? null,
      ...result,
    };
    try {
      writeReport(args.out || DEFAULT_OUT_PATH, report);
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    console.log(
      `Data breach notification ${report.verdict} (${result.errors.length} error(s))`
    );
    return report.verdict === 'PASS' ? 0 : 1;
  }
  console.error('Usage: breach-notification.mjs <deadline|validate> [options]');
  return 2;
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  const urlPath = new URL(import.meta.url).pathname.replace(
    /^\/([A-Za-z]:)/,
    '$1'
  );
  return path.resolve(process.argv[1]) === path.resolve(urlPath);
})();

if (isDirectRun) {
  process.exitCode = main(process.argv.slice(2));
}
