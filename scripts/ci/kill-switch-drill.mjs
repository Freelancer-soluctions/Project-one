#!/usr/bin/env node

// ============================================================================
// kill-switch-drill.mjs — Drill periodico del kill-switch de feature flags
// (Stage 11, change `cd-stage11-kill-switch-drill`).
// ADVISORY: evidencia operativa; NO es gate de merge ni miembro del agregador.
// ============================================================================
// Flujo del drill: flip -> time -> verify off -> verify no side effects ->
// log -> flip back -> time. La atestacion se guarda como artifact.
//
// Subcomandos:
//   verify [--config config/kill-switch-drill.json] [--now ISO] [--out]
//     Valida la configuracion (cadencia mensual staging, game day trimestral
//     prod por workflow_dispatch con aprobacion de environment, pasos, limites,
//     artifact) y el cableado real de workflows, docs y pipeline.
//   evaluate --drill <json> [--config ...] [--now ISO] [--out]
//     Evalua un registro de drill/game day: campos, orden de timestamps,
//     tiempos de apagado/restauracion, efectos secundarios, log y stop
//     condition (game day). Escribe la atestacion.
//
// Exit: 0 PASS/OK; 1 FAIL; 2 uso/lectura/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';

export const REPORT_KIND = 'stage11-kill-switch-drill';
export const ATTESTATION_KIND = 'stage11-kill-switch-drill-attestation';
export const DEFAULT_CONFIG_PATH = 'config/kill-switch-drill.json';
export const DEFAULT_OUT_PATH =
  'stage11-reports/kill-switch-drill-attestation.json';
export const DEFAULT_VERIFY_OUT_PATH =
  'stage11-reports/kill-switch-drill-verify.json';
export const MODES = ['staging-drill', 'game-day'];
export const PROVIDERS = ['launchdarkly', 'unleash'];
export const FLAG_NAME_RE = /^FEATURE_[A-Z0-9_]+$/;
export const REQUIRED_STEPS = [
  'flip',
  'time',
  'verify-off',
  'verify-no-side-effects',
  'log',
  'flip-back',
  'time',
];

const MONTHLY_CRON_RE = /^\d+ \d+ \d+ \* \*$/;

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

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function isPositiveNumber(value) {
  return Number.isFinite(value) && value > 0;
}

function readText(root, relativePath) {
  try {
    return fs.readFileSync(path.resolve(root, relativePath), 'utf8');
  } catch {
    return null;
  }
}

function readJson(filePath, label) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`Cannot read ${label} ${filePath}: ${error.message}`);
  }
}

function writeJson(outPath, report) {
  if (!outPath) return;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);
}

function sameStringArray(left, right) {
  if (!Array.isArray(left) || left.length !== right.length) return false;
  return left.every((value, index) => value === right[index]);
}

export function validateConfig(config) {
  const errors = [];
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return ['config must be an object'];
  }
  if (config.change !== 'cd-stage11-kill-switch-drill') {
    errors.push('change must be cd-stage11-kill-switch-drill');
  }
  if (config.verdict !== 'ADVISORY') {
    errors.push('verdict must be ADVISORY (no merge gate)');
  }
  if (!nonEmptyString(config.dependsOn)) {
    errors.push('dependsOn must name cd-stage11-feature-flag-kill-switch');
  }
  const adr = config.adr ?? {};
  if (!String(adr.cadence || '').includes('ADR-001')) {
    errors.push('adr.cadence must record ADR-001');
  }
  if (!String(adr.attestation || '').includes('ADR-002')) {
    errors.push('adr.attestation must record ADR-002');
  }

  const staging = config.cadence?.staging ?? {};
  if (staging.mode !== 'schedule') {
    errors.push('cadence.staging.mode must be schedule');
  }
  if (staging.frequency !== 'monthly') {
    errors.push('cadence.staging.frequency must be monthly');
  }
  if (!nonEmptyString(staging.cron) || !MONTHLY_CRON_RE.test(staging.cron)) {
    errors.push('cadence.staging.cron must be a monthly cron expression');
  }
  const production = config.cadence?.production ?? {};
  if (production.mode !== 'workflow_dispatch') {
    errors.push('cadence.production.mode must be workflow_dispatch');
  }
  if (production.frequency !== 'quarterly') {
    errors.push('cadence.production.frequency must be quarterly');
  }
  if (production.environment !== 'production') {
    errors.push('cadence.production.environment must be production');
  }
  if (production.environmentApproval !== true) {
    errors.push('cadence.production.environmentApproval must be true');
  }
  if (production.scheduled !== false) {
    errors.push('cadence.production.scheduled must be false');
  }

  const drill = config.drill ?? {};
  if (!sameStringArray(drill.steps, REQUIRED_STEPS)) {
    errors.push(`drill.steps must be ${REQUIRED_STEPS.join(' -> ')}`);
  }
  if (!isPositiveNumber(drill.maxTimeToOffSeconds)) {
    errors.push('drill.maxTimeToOffSeconds must be a positive number');
  }
  if (!isPositiveNumber(drill.maxRestoreSeconds)) {
    errors.push('drill.maxRestoreSeconds must be a positive number');
  }
  for (const environment of ['staging', 'production']) {
    if (
      !Array.isArray(drill.environments) ||
      !drill.environments.includes(environment)
    ) {
      errors.push(`drill.environments must include ${environment}`);
    }
  }

  const gameDay = config.gameDay ?? {};
  if (gameDay.environment !== 'production') {
    errors.push('gameDay.environment must be production');
  }
  if (gameDay.cadence !== 'quarterly') {
    errors.push('gameDay.cadence must be quarterly');
  }
  if (gameDay.lowRiskFeatureOnly !== true) {
    errors.push('gameDay.lowRiskFeatureOnly must be true');
  }
  if (gameDay.requiresStopCondition !== true) {
    errors.push('gameDay.requiresStopCondition must be true');
  }
  if (!isPositiveNumber(gameDay.minStopConditionLength)) {
    errors.push('gameDay.minStopConditionLength must be a positive number');
  }
  if (!nonEmptyString(gameDay.stopConditionExample)) {
    errors.push('gameDay.stopConditionExample is required');
  }
  if (!nonEmptyString(gameDay.artifact)) {
    errors.push('gameDay.artifact is required');
  }

  const attestation = config.attestation ?? {};
  if (!nonEmptyString(attestation.artifactPrefix)) {
    errors.push('attestation.artifactPrefix is required');
  }
  if (
    !Number.isFinite(attestation.retentionDays) ||
    attestation.retentionDays < 90
  ) {
    errors.push('attestation.retentionDays must be at least 90');
  }
  if (!nonEmptyString(attestation.dir) || !nonEmptyString(attestation.file)) {
    errors.push('attestation.dir and attestation.file are required');
  }

  if (!nonEmptyString(config.workflows?.drill)) {
    errors.push('workflows.drill is required');
  }
  if (!nonEmptyString(config.workflows?.gameDay)) {
    errors.push('workflows.gameDay is required');
  }
  if (!PROVIDERS.includes(config.provider?.selected)) {
    errors.push(`provider.selected must be one of ${PROVIDERS.join(', ')}`);
  }
  if (!nonEmptyString(config.provider?.fallback)) {
    errors.push('provider.fallback is required');
  }
  if (!Array.isArray(config.nonGoals) || config.nonGoals.length === 0) {
    errors.push('nonGoals must document automated kill-switch exclusion');
  }
  return errors;
}

export function evaluateDrill({ drill, config, now = new Date() } = {}) {
  const errors = [];
  const checks = {};
  const configErrors = validateConfig(config);
  if (configErrors.length > 0) {
    return {
      kind: ATTESTATION_KIND,
      verdict: 'FAIL',
      advisory: 'ADVISORY',
      checks: {},
      errors: configErrors,
      measured: null,
    };
  }
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return {
      kind: ATTESTATION_KIND,
      verdict: 'FAIL',
      advisory: 'ADVISORY',
      checks: {},
      errors: ['now must be a valid date'],
      measured: null,
    };
  }
  if (!drill || typeof drill !== 'object' || Array.isArray(drill)) {
    return {
      kind: ATTESTATION_KIND,
      verdict: 'FAIL',
      advisory: 'ADVISORY',
      checks: {},
      errors: ['drill must be an object'],
      measured: null,
    };
  }
  if (!nonEmptyString(drill.drillId)) {
    errors.push('drill must have a drillId');
  }
  const mode = drill.mode;
  if (!MODES.includes(mode)) {
    errors.push(`drill mode must be one of ${MODES.join(', ')}`);
  }
  const expectedEnvironment =
    mode === 'game-day'
      ? 'production'
      : mode === 'staging-drill'
        ? 'staging'
        : null;
  if (expectedEnvironment && drill.environment !== expectedEnvironment) {
    errors.push(`drill environment for ${mode} must be ${expectedEnvironment}`);
  }
  if (typeof drill.flag !== 'string' || !FLAG_NAME_RE.test(drill.flag)) {
    errors.push('drill flag must match FEATURE_<NAME> in uppercase');
  }
  if (!PROVIDERS.includes(drill.provider)) {
    errors.push(`drill provider must be one of ${PROVIDERS.join(', ')}`);
  }
  checks.fields = errors.length === 0;

  const dateFields = {
    startedAt: parseDate(drill.startedAt),
    flippedOffAt: parseDate(drill.flippedOffAt),
    offVerifiedAt: parseDate(drill.offVerifiedAt),
    sideEffectsVerifiedAt: parseDate(drill.sideEffectsVerifiedAt),
    loggedAt: parseDate(drill.loggedAt),
    flippedBackAt: parseDate(drill.flippedBackAt),
    completedAt: parseDate(drill.completedAt),
  };
  const missingDates = Object.entries(dateFields)
    .filter(([, value]) => !value)
    .map(([key]) => key);
  if (missingDates.length > 0) {
    errors.push(`drill is missing valid dates: ${missingDates.join(', ')}`);
  }
  checks.dates = missingDates.length === 0;

  const sideEffectsOk =
    drill.sideEffects?.checked === true && drill.sideEffects?.healthy === true;
  if (!sideEffectsOk) {
    errors.push('side effects were not verified as healthy');
  }
  checks.sideEffects = sideEffectsOk;

  const logOk =
    drill.logEntry?.audit === true && nonEmptyString(drill.logEntry?.reason);
  if (!logOk) {
    errors.push('drill log entry (audit) is missing');
  }
  checks.logEntry = logOk;

  let measured = null;
  if (checks.dates) {
    const orderedKeys = [
      'startedAt',
      'flippedOffAt',
      'offVerifiedAt',
      'sideEffectsVerifiedAt',
      'loggedAt',
      'flippedBackAt',
      'completedAt',
    ];
    let orderOk = true;
    for (let i = 1; i < orderedKeys.length; i += 1) {
      const previous = dateFields[orderedKeys[i - 1]];
      const current = dateFields[orderedKeys[i]];
      if (current.getTime() < previous.getTime()) {
        errors.push(`${orderedKeys[i]} cannot be before ${orderedKeys[i - 1]}`);
        orderOk = false;
      }
    }
    for (const key of orderedKeys) {
      if (dateFields[key].getTime() > nowDate.getTime()) {
        errors.push(`drill ${key} cannot be in the future`);
        orderOk = false;
      }
    }
    checks.order = orderOk;

    const timeToOffSeconds = Math.round(
      (dateFields.offVerifiedAt.getTime() - dateFields.startedAt.getTime()) /
        1000
    );
    const offDurationSeconds = Math.round(
      (dateFields.flippedBackAt.getTime() -
        dateFields.offVerifiedAt.getTime()) /
        1000
    );
    const restoreSeconds = Math.round(
      (dateFields.completedAt.getTime() - dateFields.flippedBackAt.getTime()) /
        1000
    );
    measured = { timeToOffSeconds, offDurationSeconds, restoreSeconds };
    const maxOff = config.drill.maxTimeToOffSeconds;
    const maxRestore = config.drill.maxRestoreSeconds;
    checks.timing = timeToOffSeconds <= maxOff && restoreSeconds <= maxRestore;
    if (timeToOffSeconds > maxOff) {
      errors.push(
        `time to verify off ${timeToOffSeconds}s exceeds max ${maxOff}s`
      );
    }
    if (restoreSeconds > maxRestore) {
      errors.push(`restore took ${restoreSeconds}s (max ${maxRestore}s)`);
    }
  }

  if (mode === 'game-day') {
    const gameDayErrors = [];
    if (drill.lowRiskConfirmed !== true) {
      gameDayErrors.push(
        'game day requires low-risk feature confirmation (lowRiskConfirmed: true)'
      );
    }
    const stopCondition =
      typeof drill.stopCondition === 'string' ? drill.stopCondition.trim() : '';
    if (stopCondition.length < config.gameDay.minStopConditionLength) {
      gameDayErrors.push(
        `game day requires a stop condition (min ${config.gameDay.minStopConditionLength} characters)`
      );
    }
    if (!/\/health|200/.test(stopCondition)) {
      gameDayErrors.push(
        'game day stop condition must reference the supported automated check (/health == 200)'
      );
    }
    if (drill.stopConditionRespected !== true) {
      gameDayErrors.push('game day stop condition was not respected');
    }
    if (
      drill.approval?.environment !== 'production' ||
      drill.approval?.reviewersRequired !== true
    ) {
      gameDayErrors.push(
        'game day requires production environment approval (reviewers required)'
      );
    }
    errors.push(...gameDayErrors);
    checks.gameDay =
      gameDayErrors.length === 0 && drill.environment === 'production';
  } else if (mode === 'staging-drill') {
    checks.gameDay = true;
  }

  return {
    kind: ATTESTATION_KIND,
    generatedAt: nowDate.toISOString(),
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    advisory: 'ADVISORY',
    drillId: drill.drillId ?? null,
    mode: mode ?? null,
    environment: drill.environment ?? null,
    flag: drill.flag ?? null,
    checks,
    errors: [...new Set(errors)],
    measured,
    thresholds: {
      maxTimeToOffSeconds: config.drill.maxTimeToOffSeconds,
      maxRestoreSeconds: config.drill.maxRestoreSeconds,
    },
  };
}

export function verifyDrillSetup({
  config,
  root = process.cwd(),
  now = new Date(),
} = {}) {
  const errors = [];
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return {
      kind: REPORT_KIND,
      verdict: 'FAIL',
      checks: {},
      errors: ['now must be a valid date'],
    };
  }
  const configErrors = validateConfig(config);
  const configOk = configErrors.length === 0;

  const drillWorkflow = readText(root, config?.workflows?.drill);
  const gameDayWorkflow = readText(root, config?.workflows?.gameDay);
  const deployText = readText(root, '.github/workflows/deploy.yml');
  const docText = readText(root, 'docs/ci-cd/stage11-kill-switch-drill.md');
  const pipelineText = readText(
    root,
    'docs/ci-cd/ci-cd-pipeline-empresarial.md'
  );

  const drillText = drillWorkflow || '';
  const drillWorkflowOk =
    configOk &&
    drillText.includes('schedule:') &&
    drillText.includes(`cron: '${config.cadence.staging.cron}'`) &&
    drillText.includes('workflow_dispatch:') &&
    drillText.includes("vars.KILL_SWITCH_DRILL_ENABLED == 'true'") &&
    drillText.includes('kill-switch-drill.mjs evaluate') &&
    drillText.includes('feature-flag-kill-switch.mjs audit') &&
    /environments\/staging\/on/.test(drillText) &&
    /"value":false/.test(drillText) &&
    /"value":true/.test(drillText) &&
    drillText.includes('offVerifiedAt') &&
    drillText.includes('sideEffectsVerifiedAt') &&
    drillText.includes('flippedBackAt') &&
    drillText.includes(
      config.attestation.artifactPrefix + '-${{ github.run_id }}'
    ) &&
    drillText.includes(`retention-days: ${config.attestation.retentionDays}`);

  const gameDayText = gameDayWorkflow || '';
  const gameDayWorkflowOk =
    configOk &&
    gameDayText.includes('workflow_dispatch:') &&
    !/^\s*schedule:/m.test(gameDayText) &&
    !gameDayText.includes('cron:') &&
    gameDayText.includes('environment: production') &&
    gameDayText.includes("vars.KILL_SWITCH_GAME_DAY_ENABLED == 'true'") &&
    gameDayText.includes('low_risk_confirmed') &&
    gameDayText.includes('stop_condition') &&
    gameDayText.includes('kill-switch-drill.mjs evaluate') &&
    gameDayText.includes('feature-flag-kill-switch.mjs audit') &&
    gameDayText.includes('stopConditionRespected') &&
    gameDayText.includes('lowRiskConfirmed') &&
    gameDayText.includes(config.gameDay.artifact + '-${{ github.run_id }}') &&
    gameDayText.includes(`retention-days: ${config.attestation.retentionDays}`);

  const noDeployGateOk =
    typeof deployText === 'string' && !deployText.includes('kill-switch-drill');

  const docsOk =
    typeof docText === 'string' &&
    /monthly|mensual/i.test(docText) &&
    /quarterly|trimestral/i.test(docText) &&
    /ADVISORY/.test(docText) &&
    /flip/i.test(docText) &&
    /attestation|atestaci/i.test(docText) &&
    /stop condition/i.test(docText);

  const pipelineBoxOk =
    typeof pipelineText === 'string' &&
    pipelineText.includes('cd-stage11-kill-switch-drill [ADVISORY] (exists)');

  const checks = {
    config: configOk,
    drillWorkflow: drillWorkflowOk,
    gameDayWorkflow: gameDayWorkflowOk,
    noDeployGate: noDeployGateOk,
    docs: docsOk,
    pipelineBox: pipelineBoxOk,
  };
  for (const [name, ok] of Object.entries(checks)) {
    if (!ok) errors.push(`check failed: ${name}`);
  }
  if (!configOk) errors.push(...configErrors);
  return {
    kind: REPORT_KIND,
    generatedAt: nowDate.toISOString(),
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    advisory: 'ADVISORY',
    checks,
    errors: [...new Set(errors)],
  };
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
  if (subcommand === 'verify') {
    const report = verifyDrillSetup({
      config,
      root: process.cwd(),
      now: nowDate,
    });
    try {
      writeJson(args.out || DEFAULT_VERIFY_OUT_PATH, report);
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    console.log(
      `Kill-switch drill setup ${report.verdict} (${report.errors.length} error(s))`
    );
    return report.verdict === 'PASS' ? 0 : 1;
  }
  if (subcommand === 'evaluate') {
    if (!args.drill || args.drill === true) {
      console.error('Usage: kill-switch-drill.mjs evaluate --drill <json>');
      return 2;
    }
    let drill;
    try {
      drill = readJson(args.drill, 'drill');
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    const report = {
      ...evaluateDrill({ drill, config, now: nowDate }),
      generatedAt: nowDate.toISOString(),
    };
    try {
      writeJson(args.out || DEFAULT_OUT_PATH, report);
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    console.log(
      `Kill-switch drill attestation ${report.verdict} (${report.errors.length} error(s))`
    );
    return report.verdict === 'PASS' ? 0 : 1;
  }
  console.error('Usage: kill-switch-drill.mjs <evaluate|verify> [options]');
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
