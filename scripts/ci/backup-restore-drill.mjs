#!/usr/bin/env node

// ============================================================================
// backup-restore-drill.mjs — Backup & restore drill (Stage 11, ADVISORY gap).
// Change `cd-stage11-backup-restore-drill`.
// ============================================================================
// Declara RPO/RTO para los datos criticos (config/backup-restore-policy.json) y
// evalua la evidencia de un drill de restore AWS-native:
//   snapshot RDS -> instancia efimera -> verificacion -> teardown -> RTO medido
//
// Mide:
//   - RPO: antiguedad del snapshot usado respecto al inicio del drill
//   - RTO: tiempo desde el inicio del drill hasta la verificacion del restore
//   - teardown: la instancia efimera se borro despues de verificar
//
// No es gate de merge (ADVISORY, gap): reporta evidencia fechada.
//
// Uso:
//   node scripts/ci/backup-restore-drill.mjs measure --drill <json> \
//     [--policy config/backup-restore-policy.json] [--now ISO] \
//     [--out stage11-reports/backup-restore-evidence.json]
//   node scripts/ci/backup-restore-drill.mjs policy \
//     [--policy config/backup-restore-policy.json] [--out ...]
//
// Exit: 0 PASS/OK; 1 FAIL; 2 uso/lectura/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';

export const REPORT_KIND = 'stage11-backup-restore-drill';
export const DEFAULT_POLICY_PATH = 'config/backup-restore-policy.json';
export const DEFAULT_OUT_PATH = 'stage11-reports/backup-restore-evidence.json';
export const DRILL_ENVIRONMENTS = ['staging'];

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

function isPositiveNumber(value) {
  return Number.isFinite(value) && value > 0;
}

export function validatePolicy(policy) {
  const errors = [];
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) {
    return ['policy must be an object'];
  }
  if (typeof policy.owner !== 'string' || policy.owner.trim() === '') {
    errors.push('policy.owner is required');
  }
  if (policy.cadence !== 'monthly') {
    errors.push('policy.cadence must be monthly');
  }
  if (!isPositiveNumber(policy.defaultRpoMinutes)) {
    errors.push('policy.defaultRpoMinutes must be a positive number');
  }
  if (!isPositiveNumber(policy.defaultRtoMinutes)) {
    errors.push('policy.defaultRtoMinutes must be a positive number');
  }
  if (!Array.isArray(policy.criticalData) || policy.criticalData.length === 0) {
    errors.push('policy.criticalData must be a non-empty array');
  } else {
    policy.criticalData.forEach((entry, index) => {
      const label = `criticalData[${index}]`;
      if (!entry || typeof entry !== 'object') {
        errors.push(`${label} must be an object`);
        return;
      }
      if (typeof entry.name !== 'string' || entry.name.trim() === '') {
        errors.push(`${label} must have a name`);
      }
      if (!isPositiveNumber(entry.rpoMinutes)) {
        errors.push(`${label} must declare rpoMinutes > 0`);
      }
      if (!isPositiveNumber(entry.rtoMinutes)) {
        errors.push(`${label} must declare rtoMinutes > 0`);
      }
    });
  }
  if (typeof policy.costNote !== 'string' || policy.costNote.trim() === '') {
    errors.push('policy.costNote must document snapshot/drill cost');
  }
  return errors;
}

function primaryTarget(policy) {
  return policy.criticalData?.[0] ?? {};
}

export function evaluateDrill({ drill, policy, now = new Date() } = {}) {
  const errors = [];
  const checks = { rto: false, rpo: false, teardown: false, costBudget: false };
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return {
      verdict: 'FAIL',
      checks: {},
      errors: ['now must be a valid date'],
    };
  }
  const policyErrors = validatePolicy(policy);
  if (policyErrors.length > 0) {
    return { verdict: 'FAIL', checks: {}, errors: policyErrors };
  }
  if (!drill || typeof drill !== 'object' || Array.isArray(drill)) {
    return { verdict: 'FAIL', checks: {}, errors: ['drill must be an object'] };
  }
  if (typeof drill.drillId !== 'string' || drill.drillId.trim() === '') {
    errors.push('drill must have a drillId');
  }
  if (!DRILL_ENVIRONMENTS.includes(drill.environment)) {
    errors.push(
      `drill environment must be one of ${DRILL_ENVIRONMENTS.join(', ')}`
    );
  }
  if (
    typeof drill.ephemeralIdentifier !== 'string' ||
    drill.ephemeralIdentifier.trim() === ''
  ) {
    errors.push(
      'drill must record the ephemeralIdentifier used for the restore'
    );
  }

  const fields = {
    startedAt: parseDate(drill.startedAt),
    snapshotAt: parseDate(drill.snapshotAt),
    restoreStartedAt: parseDate(drill.restoreStartedAt),
    restoreCompletedAt: parseDate(drill.restoreCompletedAt),
    verifiedAt: parseDate(drill.verifiedAt),
    tornDownAt: parseDate(drill.tornDownAt),
  };
  const missingDates = Object.entries(fields)
    .filter(([, value]) => !value)
    .map(([key]) => key);
  if (missingDates.length > 0) {
    errors.push(`drill is missing valid dates: ${missingDates.join(', ')}`);
  }
  checks.dates = missingDates.length === 0;
  checks.fields = errors.length === 0;

  const target = primaryTarget(policy);
  const rpoMinutes = Number.isFinite(target.rpoMinutes)
    ? target.rpoMinutes
    : policy.defaultRpoMinutes;
  const rtoMinutes = Number.isFinite(target.rtoMinutes)
    ? target.rtoMinutes
    : policy.defaultRtoMinutes;

  let measuredRtoMinutes = null;
  let measuredRpoMinutes = null;
  let withinRto = false;
  let withinRpo = false;
  let teardownOk = false;

  if (checks.dates) {
    if (fields.startedAt.getTime() > nowDate.getTime()) {
      errors.push('drill startedAt cannot be in the future');
    }
    for (const key of [
      'restoreStartedAt',
      'restoreCompletedAt',
      'verifiedAt',
      'tornDownAt',
    ]) {
      if (fields[key].getTime() > nowDate.getTime()) {
        errors.push(`drill ${key} cannot be in the future`);
      }
    }
    if (fields.restoreStartedAt.getTime() < fields.startedAt.getTime()) {
      errors.push('restoreStartedAt cannot be before startedAt');
    }
    if (
      fields.restoreCompletedAt.getTime() < fields.restoreStartedAt.getTime()
    ) {
      errors.push('restoreCompletedAt cannot be before restoreStartedAt');
    }
    if (fields.verifiedAt.getTime() < fields.restoreCompletedAt.getTime()) {
      errors.push('verifiedAt cannot be before restoreCompletedAt');
    }
    if (fields.tornDownAt.getTime() < fields.verifiedAt.getTime()) {
      errors.push(
        'tornDownAt must be after verifiedAt (teardown after verification)'
      );
    }
    measuredRtoMinutes =
      Math.round(
        ((fields.verifiedAt.getTime() - fields.startedAt.getTime()) / 60_000) *
          100
      ) / 100;
    measuredRpoMinutes =
      Math.round(
        ((fields.startedAt.getTime() - fields.snapshotAt.getTime()) / 60_000) *
          100
      ) / 100;
    withinRto = measuredRtoMinutes >= 0 && measuredRtoMinutes <= rtoMinutes;
    withinRpo = measuredRpoMinutes >= 0 && measuredRpoMinutes <= rpoMinutes;
    if (measuredRpoMinutes < 0) {
      errors.push('snapshotAt cannot be after startedAt');
    } else if (!withinRpo) {
      errors.push(
        `RPO exceeded: snapshot was ${measuredRpoMinutes} min old (max ${rpoMinutes})`
      );
    }
    if (measuredRtoMinutes < 0 || !withinRto) {
      errors.push(
        `RTO exceeded: restore took ${measuredRtoMinutes} min (max ${rtoMinutes})`
      );
    }
    teardownOk =
      fields.tornDownAt.getTime() >= fields.verifiedAt.getTime() &&
      fields.tornDownAt.getTime() <= nowDate.getTime();
    if (!teardownOk) {
      errors.push('ephemeral instance teardown is not confirmed');
    }
    const drillDurationMinutes =
      Math.round(
        ((fields.tornDownAt.getTime() - fields.startedAt.getTime()) / 60_000) *
          100
      ) / 100;
    if (
      Number.isFinite(policy.drillMaxDurationMinutes) &&
      drillDurationMinutes > policy.drillMaxDurationMinutes
    ) {
      errors.push(
        `drill took ${drillDurationMinutes} min (max ${policy.drillMaxDurationMinutes}); ephemeral cost too high`
      );
      checks.costBudget = false;
    } else {
      checks.costBudget = true;
    }
  }

  checks.rto = withinRto;
  checks.rpo = withinRpo;
  checks.teardown = teardownOk;
  const allErrorsValid = errors.length === 0;
  return {
    kind: REPORT_KIND,
    verdict: allErrorsValid ? 'PASS' : 'FAIL',
    gap: 'ADVISORY',
    checks,
    errors,
    measured: {
      rtoMinutes: measuredRtoMinutes,
      rpoMinutes: measuredRpoMinutes,
    },
    policy: {
      owner: policy.owner,
      cadence: policy.cadence,
      rpoMinutes,
      rtoMinutes,
      target: target.name ?? 'unknown',
    },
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
  const policyPath = args.policy || DEFAULT_POLICY_PATH;
  const nowDate = args.now ? parseDate(args.now) : new Date();
  if (args.now && !nowDate) {
    console.error(`Invalid --now value: ${args.now}`);
    return 2;
  }
  let policy;
  try {
    policy = readJson(policyPath, 'policy');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  if (subcommand === 'policy') {
    const errors = validatePolicy(policy);
    const report = {
      kind: REPORT_KIND,
      generatedAt: nowDate.toISOString(),
      verdict: errors.length === 0 ? 'PASS' : 'FAIL',
      errors,
      policy,
    };
    try {
      writeReport(args.out || DEFAULT_OUT_PATH, report);
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    console.log(`Backup policy ${report.verdict} (${errors.length} error(s))`);
    return report.verdict === 'PASS' ? 0 : 1;
  }
  if (subcommand === 'measure') {
    if (!args.drill || args.drill === true) {
      console.error('Usage: backup-restore-drill.mjs measure --drill <json>');
      return 2;
    }
    let drill;
    try {
      drill = readJson(args.drill, 'drill');
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    const result = evaluateDrill({ drill, policy, now: nowDate });
    const report = {
      kind: REPORT_KIND,
      generatedAt: nowDate.toISOString(),
      drillId: drill?.drillId ?? null,
      environment: drill?.environment ?? null,
      ...result,
    };
    try {
      writeReport(args.out || DEFAULT_OUT_PATH, report);
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    console.log(
      `Backup restore drill ${report.verdict} (RTO ${result.measured?.rtoMinutes ?? '?'} min, RPO ${result.measured?.rpoMinutes ?? '?'} min, ${result.errors.length} error(s))`
    );
    return report.verdict === 'PASS' ? 0 : 1;
  }
  console.error('Usage: backup-restore-drill.mjs <measure|policy> [options]');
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
