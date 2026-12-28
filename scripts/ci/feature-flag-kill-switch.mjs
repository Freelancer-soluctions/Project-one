#!/usr/bin/env node

// ============================================================================
// feature-flag-kill-switch.mjs — Kill-switch de feature flags (Stage 11).
// Change `cd-stage11-feature-flag-kill-switch` (BLOCKING condicional si hay
// flags en produccion; sin merge gate ni agregador: checklist de
// release-readiness + gate manual).
// ============================================================================
// Subcomandos:
//   verify [--config config/feature-flag-kill-switch.json] [--now ISO] [--out]
//     Valida la decision de proveedor, limites/upgrade, auditoria (30 d del
//     proveedor + fallback local), permisos, gating fail-closed, ruta BLOCKING
//     y la presencia del cableado server/workflow/registro.
//   audit --flag FEATURE_X --enabled true|false --environment staging|production
//     --actor <login> --reason <texto> [--provider launchdarkly|unleash]
//     [--run-id <id>] [--now ISO] [--out]
//     Crea la entrada de auditoria (actor, timestamp, reason, flag, entorno).
//
// Exit: 0 PASS/OK; 1 FAIL (verify); 2 uso/lectura/escritura o entrada invalida.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';

export const REPORT_KIND = 'stage11-feature-flag-kill-switch';
export const AUDIT_KIND = 'stage11-feature-flag-audit';
export const DEFAULT_CONFIG_PATH = 'config/feature-flag-kill-switch.json';
export const DEFAULT_OUT_PATH =
  'stage11-reports/feature-flag-kill-switch-report.json';
export const DEFAULT_AUDIT_OUT_PATH =
  'stage11-reports/feature-flag-toggle-audit.json';
export const FLAG_NAME_RE = /^FEATURE_[A-Z0-9_]+$/;
export const TOGGLE_ENVIRONMENTS = ['staging', 'production'];
export const PROVIDERS = ['launchdarkly', 'unleash'];
export const LD_AUDIT_RETENTION_DAYS = 30;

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

function readText(root, relativePath) {
  try {
    return fs.readFileSync(path.resolve(root, relativePath), 'utf8');
  } catch {
    return null;
  }
}

export function validateKillSwitchConfig(config) {
  const errors = [];
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return ['config must be an object'];
  }
  const provider = config.provider;
  if (!provider || typeof provider !== 'object') {
    return ['config.provider is required'];
  }
  if (!PROVIDERS.includes(provider.selected)) {
    errors.push('provider.selected must be launchdarkly or unleash');
  }
  if (provider.fallback !== 'unleash-oss') {
    errors.push('provider.fallback must be unleash-oss');
  }
  if (!nonEmptyString(provider.decision)) {
    errors.push(
      'provider.decision must document the provider decision (ADR-001)'
    );
  }
  for (const env of ['development', 'staging', 'production']) {
    if (
      !Array.isArray(provider.environments) ||
      !provider.environments.includes(env)
    ) {
      errors.push(`provider.environments must include ${env}`);
    }
  }
  const limits = provider.limits;
  if (!limits || typeof limits !== 'object') {
    errors.push('provider.limits is required');
  } else {
    if (limits.projects !== 1)
      errors.push('provider.limits.projects must be 1');
    if (limits.environments !== 3)
      errors.push('provider.limits.environments must be 3');
    if (limits.serviceConnections !== 5) {
      errors.push('provider.limits.serviceConnections must be 5');
    }
    if (limits.clientMau !== 1000)
      errors.push('provider.limits.clientMau must be 1000');
    if (limits.flags !== 'unlimited') {
      errors.push('provider.limits.flags must be unlimited');
    }
  }
  if (!provider.upgrade || provider.upgrade.plan !== 'Foundation') {
    errors.push('provider.upgrade.plan must be Foundation');
  } else if (!nonEmptyString(provider.upgrade.note)) {
    errors.push('provider.upgrade.note must document the upgrade plan');
  }
  const unleash = provider.unleashFallback;
  if (!unleash || typeof unleash !== 'object') {
    errors.push('provider.unleashFallback is required');
  } else {
    if (unleash.license !== 'AGPL-3.0') {
      errors.push('provider.unleashFallback.license must be AGPL-3.0');
    }
    if (unleash.licenseReviewRequired !== true) {
      errors.push(
        'provider.unleashFallback.licenseReviewRequired must be true'
      );
    }
    if (unleash.environments !== 2) {
      errors.push('provider.unleashFallback.environments must be 2');
    }
    if (unleash.flags !== 5000) {
      errors.push('provider.unleashFallback.flags must be 5000');
    }
  }
  const secrets = provider.secrets;
  if (!secrets || typeof secrets !== 'object') {
    errors.push('provider.secrets is required');
  } else if (secrets.serverSdkKeyNeverClient !== true) {
    errors.push('provider.secrets.serverSdkKeyNeverClient must be true');
  }
  const permissions = provider.permissions;
  if (!permissions || typeof permissions !== 'object') {
    errors.push('provider.permissions is required');
  } else {
    if (
      !Array.isArray(permissions.allowedToggleRoles) ||
      permissions.allowedToggleRoles.length === 0
    ) {
      errors.push('provider.permissions.allowedToggleRoles is required');
    }
    if (permissions.leastPrivilege !== true) {
      errors.push('provider.permissions.leastPrivilege must be true');
    }
    if (!nonEmptyString(permissions.operatorGroup)) {
      errors.push('provider.permissions.operatorGroup is required');
    }
  }
  const audit = provider.audit;
  if (!audit || typeof audit !== 'object') {
    errors.push('provider.audit is required');
  } else {
    const changeHistory = audit.providerChangeHistory;
    if (!changeHistory || typeof changeHistory !== 'object') {
      errors.push(
        'provider.audit.providerChangeHistory is required (task 1.6)'
      );
    } else {
      if (changeHistory.available !== true) {
        errors.push(
          'provider.audit.providerChangeHistory.available must be true'
        );
      }
      if (changeHistory.retentionDays !== LD_AUDIT_RETENTION_DAYS) {
        errors.push(
          `provider.audit.providerChangeHistory.retentionDays must be ${LD_AUDIT_RETENTION_DAYS}`
        );
      }
      if (!nonEmptyString(changeHistory.verifiedAt)) {
        errors.push(
          'provider.audit.providerChangeHistory.verifiedAt is required'
        );
      }
      if (
        !Array.isArray(changeHistory.sources) ||
        changeHistory.sources.length === 0
      ) {
        errors.push(
          'provider.audit.providerChangeHistory.sources are required'
        );
      }
    }
    const fallback = audit.fallback;
    if (!fallback || typeof fallback !== 'object') {
      errors.push('provider.audit.fallback is required');
    } else {
      if (!nonEmptyString(fallback.workflow)) {
        errors.push('provider.audit.fallback.workflow is required');
      }
      if (!nonEmptyString(fallback.artifact)) {
        errors.push('provider.audit.fallback.artifact is required');
      }
      if (
        !Number.isFinite(fallback.retentionDays) ||
        fallback.retentionDays < 90
      ) {
        errors.push('provider.audit.fallback.retentionDays must be >= 90');
      }
      for (const field of [
        'actor',
        'timestamp',
        'reason',
        'flag',
        'environment',
      ]) {
        if (
          !Array.isArray(fallback.fields) ||
          !fallback.fields.includes(field)
        ) {
          errors.push(`provider.audit.fallback.fields must include ${field}`);
        }
      }
    }
  }
  const gating = config.gating;
  if (!gating || typeof gating !== 'object') {
    errors.push('config.gating is required');
  } else {
    if (gating.failClosedDefault !== true) {
      errors.push('gating.failClosedDefault must be true');
    }
    if (!nonEmptyString(gating.criticalFlagsRule)) {
      errors.push('gating.criticalFlagsRule is required (ADR-002)');
    }
  }
  const blocking = config.blockingEnforcement;
  if (!blocking || typeof blocking !== 'object') {
    errors.push('config.blockingEnforcement is required');
  } else {
    if (!/release-readiness/i.test(String(blocking.path))) {
      errors.push(
        'blockingEnforcement.path must include release-readiness checklist'
      );
    }
    if (!/manual gate/i.test(String(blocking.path))) {
      errors.push('blockingEnforcement.path must include manual gate');
    }
    if (!/excluded/i.test(String(blocking.aggregator))) {
      errors.push('blockingEnforcement.aggregator must state exclusion');
    }
  }
  return errors;
}

// Structural smoke check (string presence / wiring evidence), not functional runtime validation.
export function verifyKillSwitch({
  config,
  root = process.cwd(),
  now = new Date(),
} = {}) {
  const configErrors = validateKillSwitchConfig(config);
  const serverPath = 'apps/server/src/config/feature-flags.ts';
  const binPath = 'apps/server/src/bin/index.ts';
  const workflowPath =
    config?.provider?.audit?.fallback?.workflow ||
    '.github/workflows/feature-flag-kill-switch.yml';
  const registryValidatorPath = 'scripts/ci/feature-flag-registry.mjs';
  const serverText = readText(root, serverPath);
  const binText = readText(root, binPath);
  const workflowText = readText(root, workflowPath);
  const registryValidatorText = readText(root, registryValidatorPath);
  const errors = [...configErrors];
  const checks = {
    config: configErrors.length === 0,
    providerDecision:
      config?.provider?.selected === 'launchdarkly' &&
      config?.provider?.plan === 'Developer',
    growthLimits:
      config?.provider?.limits?.serviceConnections === 5 &&
      config?.provider?.limits?.clientMau === 1000 &&
      config?.provider?.upgrade?.plan === 'Foundation',
    audit:
      config?.provider?.audit?.providerChangeHistory?.available === true &&
      config?.provider?.audit?.providerChangeHistory?.retentionDays === 30 &&
      nonEmptyString(config?.provider?.audit?.fallback?.artifact),
    permissions:
      config?.provider?.permissions?.leastPrivilege === true &&
      Array.isArray(config?.provider?.permissions?.allowedToggleRoles),
    serverGating:
      typeof serverText === 'string' &&
      serverText.includes('createLiveFeatureFlags') &&
      serverText.includes('createLaunchDarklyProvider') &&
      serverText.includes('createUnleashProvider') &&
      serverText.includes('initFeatureFlagsFromEnv') &&
      /fail-closed/i.test(serverText),
    serverWiring:
      typeof binText === 'string' &&
      binText.includes('initFeatureFlagsFromEnv'),
    workflow:
      typeof workflowText === 'string' &&
      workflowText.includes('workflow_dispatch:') &&
      workflowText.includes('feature-flag-kill-switch.mjs audit') &&
      workflowText.includes(
        'evidence-feature-flag-toggle-${{ github.run_id }}'
      ),
    registryFallback:
      typeof registryValidatorText === 'string' &&
      registryValidatorText.includes('cached-last-known-good') &&
      /critical/i.test(registryValidatorText),
    blockingPath:
      config?.blockingEnforcement?.noMergeGate === true &&
      /manual gate/i.test(String(config?.blockingEnforcement?.path || '')),
  };
  for (const [name, ok] of Object.entries(checks)) {
    if (!ok) errors.push(`check failed: ${name}`);
  }
  const nowDate = now instanceof Date ? now : parseDate(now);
  return {
    kind: REPORT_KIND,
    generatedAt: nowDate ? nowDate.toISOString() : null,
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    checks,
    errors: [...new Set(errors)],
    provider: config?.provider?.selected ?? null,
    auditRetentionDays:
      config?.provider?.audit?.providerChangeHistory?.retentionDays ?? null,
  };
}

export function createAuditEntry({
  config,
  flag,
  enabled,
  environment,
  actor,
  reason,
  provider,
  runId = null,
  now = new Date(),
} = {}) {
  const errors = [];
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return { ok: false, errors: ['now must be a valid date'], entry: null };
  }
  if (typeof flag !== 'string' || !FLAG_NAME_RE.test(flag)) {
    errors.push('flag must match FEATURE_<NAME> in uppercase');
  }
  let parsedEnabled = enabled;
  if (enabled === 'true') parsedEnabled = true;
  else if (enabled === 'false') parsedEnabled = false;
  if (typeof parsedEnabled !== 'boolean') {
    errors.push('enabled must be true or false');
  }
  if (!TOGGLE_ENVIRONMENTS.includes(environment)) {
    errors.push(`environment must be one of ${TOGGLE_ENVIRONMENTS.join(', ')}`);
  }
  if (!nonEmptyString(actor)) {
    errors.push('actor is required');
  }
  if (typeof reason !== 'string' || reason.trim().length < 5) {
    errors.push('reason is required (min 5 characters)');
  }
  const selectedProvider =
    provider || config?.provider?.selected || 'launchdarkly';
  if (!PROVIDERS.includes(selectedProvider)) {
    errors.push(`provider must be one of ${PROVIDERS.join(', ')}`);
  }
  if (errors.length > 0) {
    return { ok: false, errors, entry: null };
  }
  return {
    ok: true,
    errors: [],
    entry: {
      kind: AUDIT_KIND,
      generatedAt: nowDate.toISOString(),
      audit: {
        action: parsedEnabled ? 'toggle-on' : 'toggle-off',
        flag,
        enabled: parsedEnabled,
        environment,
        actor: actor.trim(),
        timestamp: nowDate.toISOString(),
        reason: reason.trim(),
        provider: selectedProvider,
        runId: runId ?? null,
        source: 'workflow_dispatch',
        noRedeploy: true,
      },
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

function writeJson(outPath, report) {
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
  if (subcommand === 'verify') {
    const report = verifyKillSwitch({
      config,
      root: process.cwd(),
      now: nowDate,
    });
    try {
      writeJson(args.out || DEFAULT_OUT_PATH, report);
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    console.log(
      `Feature flag kill-switch verification ${report.verdict} (${report.errors.length} error(s))`
    );
    return report.verdict === 'PASS' ? 0 : 1;
  }
  if (subcommand === 'audit') {
    if (
      !args.flag ||
      !args.actor ||
      !args.reason ||
      args.enabled === undefined ||
      !args.environment
    ) {
      console.error(
        'Usage: feature-flag-kill-switch.mjs audit --flag FEATURE_X --enabled true|false --environment staging|production --actor <login> --reason <text>'
      );
      return 2;
    }
    const result = createAuditEntry({
      config,
      flag: args.flag,
      enabled: args.enabled,
      environment: args.environment,
      actor: args.actor,
      reason: args.reason,
      provider: args.provider,
      runId: args['run-id'] ?? null,
      now: nowDate,
    });
    if (!result.ok) {
      console.error(result.errors.join('; '));
      return 2;
    }
    try {
      writeJson(args.out || DEFAULT_AUDIT_OUT_PATH, result.entry);
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    console.log(
      `Feature flag audit ${result.entry.audit.action}: ${result.entry.audit.flag} (${result.entry.audit.environment}) by ${result.entry.audit.actor}`
    );
    return 0;
  }
  console.error('Usage: feature-flag-kill-switch.mjs <verify|audit> [options]');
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
