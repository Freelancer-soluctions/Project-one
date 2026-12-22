#!/usr/bin/env node

// ============================================================================
// secret-rotation-audit.mjs — Auditoria de rotacion de secretos (Stage 11,
// change `cd-stage11-secret-rotation-audit`).
// ============================================================================
// Subcomandos:
//   verify [--inventory config/secret-rotation.inventory.json] [--now ISO] [--out]
//     Valida el inventario (clases DB / third-party tokens / deploy
//     credentials, max age, last rotation, expiry alert), el workflow separado
//     (skip flag SECRET_ROTATION_AUDIT_ENABLED, OIDC, recoleccion ECS +
//     Secrets Manager/SSM, force-new-deployment, evidencia 90d), la exclusion
//     del agregador (sin job en deploy.yml), la ausencia de credenciales de
//     larga duracion en CI (OIDC) y la documentacion/trazabilidad.
//   audit --input <json> [--inventory ...] [--environment staging|production]
//     [--approve-force-production] [--now ISO] [--out]
//     Verifica que las tasks ECS en ejecucion arrancaron DESPUES de la ultima
//     rotacion (ADR-002), emite alertas de expiracion, decide force-new-deployment
//     (automatico en staging; en production requiere aprobacion) y audita que
//     CI no use credenciales estaticas de larga duracion (OIDC, Stage 6).
//
// Exit: 0 PASS; 1 FAIL; 2 uso/lectura/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';

export const VERIFY_KIND = 'stage11-secret-rotation-audit-verify';
export const AUDIT_KIND = 'stage11-secret-rotation-audit';
export const ALERT_KIND = 'stage11-secret-rotation-alert';
export const DEFAULT_INVENTORY_PATH = 'config/secret-rotation.inventory.json';
export const DEFAULT_VERIFY_OUT_PATH =
  'stage11-reports/secret-rotation-audit-verify.json';
export const DEFAULT_AUDIT_OUT_PATH =
  'stage11-reports/secret-rotation-audit-report.json';
export const PIPELINE_MARK =
  'cd-stage11-secret-rotation-audit [BLOCKING] (exists)';
export const REQUIRED_CLASSES = [
  'database',
  'thirdPartyTokens',
  'deployCredentials',
];
export const VALID_ENVIRONMENTS = ['staging', 'production'];
export const VALID_PROVIDERS = [
  'secrets-manager',
  'ssm',
  'github-secret',
  'oidc-role',
];
export const VALID_ROTATION_SOURCES = ['secrets-manager', 'ssm', 'manual'];
const DAY_MS = 86_400_000;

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

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readText(root, relativePath, overrides = {}) {
  if (Object.prototype.hasOwnProperty.call(overrides, relativePath)) {
    const value = overrides[relativePath];
    return typeof value === 'string' ? value : null;
  }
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

function validateExpiryAlert(alert, label, errors) {
  if (!isPlainObject(alert)) {
    errors.push(`${label} is required`);
    return;
  }
  if (alert.enabled !== true) {
    errors.push(`${label}.enabled must be true`);
  }
  if (
    typeof alert.windowDaysBefore !== 'number' ||
    !Number.isFinite(alert.windowDaysBefore) ||
    alert.windowDaysBefore <= 0
  ) {
    errors.push(`${label}.windowDaysBefore must be a positive number`);
  }
  if (!nonEmptyString(alert.channel)) {
    errors.push(`${label}.channel is required`);
  }
}

function validateClasses(classes, errors) {
  if (!isPlainObject(classes)) {
    errors.push('classes is required');
    return;
  }
  for (const cls of REQUIRED_CLASSES) {
    const def = classes[cls];
    if (!isPlainObject(def)) {
      errors.push(`classes.${cls} is required`);
      continue;
    }
    if (!nonEmptyString(def.label)) {
      errors.push(`classes.${cls}.label is required`);
    }
    if (!nonEmptyString(def.description)) {
      errors.push(`classes.${cls}.description is required`);
    }
    if (
      typeof def.maxAgeDays !== 'number' ||
      !Number.isFinite(def.maxAgeDays) ||
      def.maxAgeDays <= 0
    ) {
      errors.push(`classes.${cls}.maxAgeDays must be a positive number`);
    }
    validateExpiryAlert(def.expiryAlert, `classes.${cls}.expiryAlert`, errors);
  }
}

function validateSecret(secret, index, classes, seenIds, errors) {
  const label = `secrets[${index}]`;
  if (!isPlainObject(secret)) {
    errors.push(`${label} must be an object`);
    return;
  }
  const id = nonEmptyString(secret.id) ? secret.id : label;
  if (!nonEmptyString(secret.id)) errors.push(`${label} must have an id`);
  else if (seenIds.has(secret.id)) errors.push(`duplicate secret id "${id}"`);
  else seenIds.add(secret.id);
  if (!nonEmptyString(secret.name)) {
    errors.push(`secret "${id}" must have a name`);
  }
  if (
    secret.environment !== 'staging' &&
    secret.environment !== 'production' &&
    secret.environment !== 'all'
  ) {
    errors.push(
      `secret "${id}" environment must be staging, production or all`
    );
  }
  if (!REQUIRED_CLASSES.includes(secret.class)) {
    errors.push(
      `secret "${id}" class must be one of ${REQUIRED_CLASSES.join(', ')}`
    );
  }
  if (!VALID_PROVIDERS.includes(secret.provider)) {
    errors.push(
      `secret "${id}" provider must be one of ${VALID_PROVIDERS.join(', ')}`
    );
  }
  if (!nonEmptyString(secret.secretId)) {
    errors.push(`secret "${id}" must have a secretId`);
  }
  if (typeof secret.autoRotation !== 'boolean') {
    errors.push(`secret "${id}" autoRotation must be a boolean`);
  }
  if (
    typeof secret.maxAgeDays !== 'number' ||
    !Number.isFinite(secret.maxAgeDays) ||
    secret.maxAgeDays <= 0
  ) {
    errors.push(`secret "${id}" maxAgeDays must be a positive number`);
  } else {
    const classMax = classes?.[secret.class]?.maxAgeDays;
    if (typeof classMax === 'number' && secret.maxAgeDays > classMax) {
      errors.push(
        `secret "${id}" maxAgeDays (${secret.maxAgeDays}) must be <= class max (${classMax})`
      );
    }
  }
  if (!parseDate(secret.lastRotatedAt)) {
    errors.push(`secret "${id}" must have a valid ISO lastRotatedAt date`);
  }
  if (!VALID_ROTATION_SOURCES.includes(secret.lastRotationSource)) {
    errors.push(
      `secret "${id}" lastRotationSource must be one of ${VALID_ROTATION_SOURCES.join(', ')}`
    );
  }
  validateExpiryAlert(secret.expiryAlert, `secret "${id}" expiryAlert`, errors);
}

export function validateInventory(inventory) {
  const errors = [];
  if (!isPlainObject(inventory)) {
    return ['inventory must be an object'];
  }
  if (inventory.change !== 'cd-stage11-secret-rotation-audit') {
    errors.push('change must be cd-stage11-secret-rotation-audit');
  }
  if (inventory.verdict !== 'BLOCKING') {
    errors.push('verdict must be BLOCKING');
  }
  const platform = inventory.platform;
  if (!isPlainObject(platform)) {
    errors.push('platform is required');
  } else {
    if (platform.mechanism !== 'ecs-secrets-manager-ssm') {
      errors.push(
        'platform.mechanism must be ecs-secrets-manager-ssm (ADR-001)'
      );
    }
    if (platform.adr !== 'ADR-001') {
      errors.push('platform.adr must be ADR-001');
    }
    if (!nonEmptyString(platform.note)) {
      errors.push('platform.note is required');
    }
  }
  validateClasses(inventory.classes, errors);
  const expiry = inventory.expiryAlert;
  if (!isPlainObject(expiry)) {
    errors.push('expiryAlert is required');
  } else {
    if (expiry.enabled !== true) {
      errors.push('expiryAlert.enabled must be true');
    }
    if (!nonEmptyString(expiry.channel)) {
      errors.push('expiryAlert.channel is required');
    }
    if (!/^SEV[1-4]$/.test(String(expiry.severity || ''))) {
      errors.push('expiryAlert.severity must be SEV1..SEV4');
    }
    if (
      typeof expiry.windowDaysBefore !== 'number' ||
      expiry.windowDaysBefore <= 0
    ) {
      errors.push('expiryAlert.windowDaysBefore must be positive');
    }
    if (!nonEmptyString(expiry.note)) {
      errors.push('expiryAlert.note is required');
    }
  }
  const sources = inventory.rotationDateSources;
  if (!isPlainObject(sources)) {
    errors.push('rotationDateSources is required');
  } else {
    if (sources.adr !== 'ADR-003') {
      errors.push('rotationDateSources.adr must be ADR-003');
    }
    for (const source of VALID_ROTATION_SOURCES) {
      if (!nonEmptyString(sources[source])) {
        errors.push(`rotationDateSources.${source} is required`);
      }
    }
  }
  const rule = inventory.rotationRule;
  if (
    !isPlainObject(rule) ||
    rule.adr !== 'ADR-002' ||
    !nonEmptyString(rule.rule) ||
    !rule.rule.includes('startedAt') ||
    !rule.rule.includes('lastRotatedAt')
  ) {
    errors.push(
      'rotationRule must be ADR-002 with rule comparing startedAt > lastRotatedAt'
    );
  }
  const force = inventory.forceNewDeployment;
  if (!isPlainObject(force)) {
    errors.push('forceNewDeployment is required');
  } else {
    if (force.staging !== 'automatic') {
      errors.push('forceNewDeployment.staging must be automatic');
    }
    if (force.production !== 'approval-required') {
      errors.push('forceNewDeployment.production must be approval-required');
    }
    if (!nonEmptyString(force.approvalInput)) {
      errors.push('forceNewDeployment.approvalInput is required');
    }
    if (!String(force.command || '').includes('--force-new-deployment')) {
      errors.push(
        'forceNewDeployment.command must use aws ecs update-service --force-new-deployment'
      );
    }
  }
  const ci = inventory.ciCredentials;
  if (!isPlainObject(ci)) {
    errors.push('ciCredentials is required');
  } else {
    if (ci.requireOidc !== true) {
      errors.push('ciCredentials.requireOidc must be true');
    }
    if (ci.oidcAction !== 'aws-actions/configure-aws-credentials') {
      errors.push(
        'ciCredentials.oidcAction must be aws-actions/configure-aws-credentials'
      );
    }
    if (ci.oidcInput !== 'role-to-assume') {
      errors.push('ciCredentials.oidcInput must be role-to-assume');
    }
    if (
      !Array.isArray(ci.forbidden) ||
      ci.forbidden.length === 0 ||
      !ci.forbidden.every(nonEmptyString)
    ) {
      errors.push('ciCredentials.forbidden must be a non-empty list');
    }
    if (!Array.isArray(ci.allowedTestLiterals)) {
      errors.push('ciCredentials.allowedTestLiterals must be an array');
    }
    if (!nonEmptyString(ci.note)) {
      errors.push('ciCredentials.note is required');
    }
  }
  const secrets = inventory.secrets;
  if (!Array.isArray(secrets) || secrets.length === 0) {
    errors.push('secrets must be a non-empty array');
  } else {
    const seenIds = new Set();
    secrets.forEach((secret, index) =>
      validateSecret(secret, index, inventory.classes, seenIds, errors)
    );
    for (const cls of REQUIRED_CLASSES) {
      if (!secrets.some((secret) => secret.class === cls)) {
        errors.push(`secrets must include at least one entry of class ${cls}`);
      }
    }
    for (const env of VALID_ENVIRONMENTS) {
      if (
        !secrets.some(
          (secret) => secret.environment === env || secret.environment === 'all'
        )
      ) {
        errors.push(`secrets must cover environment ${env}`);
      }
    }
  }
  const workflow = inventory.workflow;
  if (!isPlainObject(workflow)) {
    errors.push('workflow is required');
  } else {
    if (workflow.path !== '.github/workflows/secret-rotation-audit.yml') {
      errors.push(
        'workflow.path must be .github/workflows/secret-rotation-audit.yml'
      );
    }
    if (workflow.job !== 'secret-rotation-audit') {
      errors.push('workflow.job must be secret-rotation-audit');
    }
    if (workflow.enabledFlag !== 'SECRET_ROTATION_AUDIT_ENABLED') {
      errors.push('workflow.enabledFlag must be SECRET_ROTATION_AUDIT_ENABLED');
    }
    if (workflow.artifact !== 'evidence-secret-rotation-audit-<run_id>') {
      errors.push(
        'workflow.artifact must be evidence-secret-rotation-audit-<run_id>'
      );
    }
    if (workflow.retentionDays !== 90) {
      errors.push('workflow.retentionDays must be 90');
    }
    if (workflow.excludedFromAggregator !== true) {
      errors.push('workflow.excludedFromAggregator must be true');
    }
    if (
      !Array.isArray(workflow.requiredVars) ||
      workflow.requiredVars.length === 0
    ) {
      errors.push('workflow.requiredVars is required');
    }
  }
  const documentation = inventory.documentation;
  if (
    !isPlainObject(documentation) ||
    !nonEmptyString(documentation.doc) ||
    !nonEmptyString(documentation.traceability) ||
    !nonEmptyString(documentation.design)
  ) {
    errors.push('documentation must define doc, traceability and design paths');
  }
  const verification = inventory.verification;
  if (
    !isPlainObject(verification) ||
    verification.script !== 'scripts/ci/secret-rotation-audit.mjs' ||
    !nonEmptyString(verification.sampleStagingInput)
  ) {
    errors.push(
      'verification must define script scripts/ci/secret-rotation-audit.mjs and sampleStagingInput'
    );
  }
  return errors;
}

/**
 * Resuelve la fecha de ultima rotacion de un secreto (ADR-003).
 *
 * @param {any} secret
 * @param {Record<string, any>} metadata
 */
export function resolveLastRotation(secret, metadata = {}) {
  const entry =
    isPlainObject(metadata) && isPlainObject(secret)
      ? metadata[secret.id]
      : null;
  if (entry && parseDate(entry.lastRotatedAt)) {
    return {
      lastRotatedAt: entry.lastRotatedAt,
      source: nonEmptyString(entry.source) ? entry.source : secret.provider,
    };
  }
  if (secret && parseDate(secret.lastRotatedAt)) {
    return {
      lastRotatedAt: secret.lastRotatedAt,
      source: secret.lastRotationSource || 'manual',
    };
  }
  return null;
}

export function auditSecrets({ inventory, metadata = {}, environment, now }) {
  const errors = [];
  const rotationErrors = [];
  const expiryErrors = [];
  const alerts = [];
  const secrets = Array.isArray(inventory?.secrets)
    ? inventory.secrets.filter(
        (secret) =>
          secret &&
          (secret.environment === environment || secret.environment === 'all')
      )
    : [];
  if (secrets.length === 0) {
    errors.push(`no secrets in inventory for environment ${environment}`);
    return {
      results: [],
      alerts: [],
      errors,
      rotationErrors,
      expiryErrors,
      latestRotationAt: null,
    };
  }
  let latestDate = null;
  for (const secret of secrets) {
    const resolved = resolveLastRotation(secret, metadata);
    if (!resolved) {
      const message = `secret "${secret.id}" has no valid last rotation date`;
      rotationErrors.push(message);
      continue;
    }
    const lastDate = parseDate(resolved.lastRotatedAt);
    if (!lastDate) {
      const message = `secret "${secret.id}" last rotation date is invalid`;
      rotationErrors.push(message);
      continue;
    }
    if (lastDate.getTime() > now.getTime()) {
      const message = `secret "${secret.id}" last rotation date is in the future`;
      rotationErrors.push(message);
      continue;
    }
    if (!latestDate || lastDate.getTime() > latestDate.getTime()) {
      latestDate = lastDate;
    }
    const maxAgeDays = secret.maxAgeDays;
    const expiresAt = new Date(lastDate.getTime() + maxAgeDays * DAY_MS);
    const ageDays = Math.floor((now.getTime() - lastDate.getTime()) / DAY_MS);
    const daysUntilExpiry = Math.ceil(
      (expiresAt.getTime() - now.getTime()) / DAY_MS
    );
    const expired = now.getTime() > expiresAt.getTime();
    const alertConfig = isPlainObject(secret.expiryAlert)
      ? secret.expiryAlert
      : {};
    const windowDaysBefore =
      typeof alertConfig.windowDaysBefore === 'number'
        ? alertConfig.windowDaysBefore
        : inventory.expiryAlert?.windowDaysBefore;
    const expiryAlert =
      alertConfig.enabled === true &&
      typeof windowDaysBefore === 'number' &&
      daysUntilExpiry <= windowDaysBefore;
    if (expiryAlert) {
      alerts.push({
        kind: ALERT_KIND,
        type: 'expiry',
        secret: secret.id,
        name: secret.name,
        class: secret.class,
        environment: secret.environment,
        severity: inventory.expiryAlert?.severity || 'SEV2',
        channel:
          alertConfig.channel || inventory.expiryAlert?.channel || 'MONITORING',
        lastRotatedAt: resolved.lastRotatedAt,
        expiresAt: expiresAt.toISOString(),
        daysUntilExpiry,
        expired,
        message: expired
          ? `secret "${secret.id}" is expired (max age ${maxAgeDays} days)`
          : `secret "${secret.id}" expires in ${daysUntilExpiry} day(s) (max age ${maxAgeDays} days)`,
      });
    }
    if (expired) {
      expiryErrors.push(
        `secret "${secret.id}" is expired (last rotation ${resolved.lastRotatedAt}, max age ${maxAgeDays} days)`
      );
    }
    // Push resolved results below (kept in same order as inventory).
    secret.lastRotatedAtResolved = resolved.lastRotatedAt;
    secret.rotationSourceResolved = resolved.source;
    resultsEntries.push({
      id: secret.id,
      name: secret.name,
      class: secret.class,
      environment: secret.environment,
      provider: secret.provider,
      autoRotation: secret.autoRotation,
      maxAgeDays,
      lastRotatedAt: resolved.lastRotatedAt,
      rotationSource: resolved.source,
      ageDays,
      expiresAt: expiresAt.toISOString(),
      daysUntilExpiry,
      expired,
      expiryAlert,
    });
  }
  errors.push(...rotationErrors, ...expiryErrors);
  return {
    results: resultsEntries,
    alerts,
    errors,
    rotationErrors,
    expiryErrors,
    latestRotationAt: latestDate ? latestDate.toISOString() : null,
  };
}

// Helper array declared outside loop to avoid reassigning a const binding.
const resultsEntries = [];

export function evaluateTasksAfterRotation({
  tasks,
  latestRotationAt,
  environment = 'staging',
  approveForceProduction = false,
} = {}) {
  const errors = [];
  const alerts = [];
  const stale = [];
  let checked = 0;
  const latestDate = parseDate(latestRotationAt);
  if (!latestDate) {
    errors.push('latestRotationAt must be a valid ISO date');
  }
  if (!Array.isArray(tasks)) {
    errors.push('tasks must be an array');
  } else if (tasks.length === 0) {
    errors.push('tasks must be a non-empty array');
  } else {
    for (let i = 0; i < tasks.length; i += 1) {
      const task = tasks[i];
      if (!isPlainObject(task)) {
        errors.push(`tasks[${i}] must be an object`);
        continue;
      }
      if (task.lastStatus && task.lastStatus !== 'RUNNING') continue;
      checked += 1;
      const label = nonEmptyString(task.taskArn) ? task.taskArn : `tasks[${i}]`;
      const started = parseDate(task.startedAt);
      if (!started) {
        errors.push(`task "${label}" must have a valid startedAt`);
        continue;
      }
      if (latestDate && started.getTime() <= latestDate.getTime()) {
        stale.push({
          taskArn: task.taskArn ?? null,
          startedAt: task.startedAt,
          latestRotationAt,
        });
      }
    }
    if (checked === 0) {
      errors.push('tasks must include at least one running task');
    }
  }
  let forceNewDeployment = false;
  let requiresApproval = false;
  if (stale.length > 0) {
    errors.push(
      `${stale.length} running task(s) started before the last secret rotation`
    );
    alerts.push({
      kind: ALERT_KIND,
      type: 'stale-tasks',
      severity: 'SEV1',
      channel: 'RESPONSE',
      latestRotationAt,
      staleTasks: stale,
      message:
        'Running ECS tasks started before the last secret rotation; a new deployment is required.',
    });
    if (environment === 'staging') {
      forceNewDeployment = true;
    } else if (environment === 'production') {
      if (approveForceProduction) {
        forceNewDeployment = true;
      } else {
        requiresApproval = true;
        alerts.push({
          kind: ALERT_KIND,
          type: 'force-redeploy-approval',
          severity: 'SEV2',
          channel: 'RESPONSE',
          latestRotationAt,
          message:
            'Stale tasks detected in production; approve force-new-deployment before forcing.',
        });
      }
    }
  }
  return {
    checked,
    stale,
    alerts,
    errors,
    forceNewDeployment,
    requiresApproval,
  };
}

export function auditCiCredentials({
  root = process.cwd(),
  overrides = {},
} = {}) {
  const findings = [];
  let workflowsScanned = 0;
  let oidcSteps = 0;
  let workflowFiles = [];
  const workflowsDir = path.resolve(root, '.github/workflows');
  try {
    workflowFiles = fs
      .readdirSync(workflowsDir)
      .filter((name) => /\.ya?ml$/i.test(name))
      .sort();
  } catch {
    findings.push('cannot read .github/workflows directory');
  }
  if (workflowFiles.length === 0 && findings.length === 0) {
    findings.push('.github/workflows has no workflow files');
  }
  const literalKeyRegex =
    /^\s*(?:aws-access-key-id|aws-secret-access-key)\s*:\s*(.+)$/gm;
  const secretEnvRegex =
    /AWS_(?:ACCESS_KEY_ID|SECRET_ACCESS_KEY|SESSION_TOKEN)\s*:\s*\$\{\{\s*secrets\./;
  const secretRefRegex =
    /secrets\.(?:AWS_ACCESS_KEY_ID|AWS_SECRET_ACCESS_KEY|AWS_SESSION_TOKEN|[A-Z0-9_]*(?:ACCESS_KEY|SECRET_KEY)[A-Z0-9_]*)/;
  for (const file of workflowFiles) {
    workflowsScanned += 1;
    const relativePath = `.github/workflows/${file}`;
    const text = readText(root, relativePath, overrides);
    if (text === null) continue;
    if (secretEnvRegex.test(text) || secretRefRegex.test(text)) {
      findings.push(
        `workflow "${relativePath}" references long-lived AWS credentials/secrets`
      );
    }
    let match;
    literalKeyRegex.lastIndex = 0;
    while ((match = literalKeyRegex.exec(text)) !== null) {
      const value = match[1].trim();
      if (value === 'test' || value === "''" || value === '""') continue;
      findings.push(
        `workflow "${relativePath}" uses static aws access key input (${value})`
      );
    }
    let doc;
    try {
      doc = parseYaml(text);
    } catch {
      continue;
    }
    const jobs = isPlainObject(doc?.jobs) ? doc.jobs : {};
    for (const [jobId, job] of Object.entries(jobs)) {
      if (!isPlainObject(job) || !Array.isArray(job.steps)) continue;
      for (const step of job.steps) {
        if (!isPlainObject(step)) continue;
        const uses = String(step.uses || '');
        if (!uses.startsWith('aws-actions/configure-aws-credentials@')) {
          continue;
        }
        oidcSteps += 1;
        const withConfig = isPlainObject(step.with) ? step.with : {};
        if (!nonEmptyString(String(withConfig['role-to-assume'] || ''))) {
          findings.push(
            `workflow "${relativePath}" job "${jobId}" configure-aws-credentials must use role-to-assume (OIDC)`
          );
        }
        if (
          nonEmptyString(String(withConfig['aws-access-key-id'] || '')) ||
          nonEmptyString(String(withConfig['aws-secret-access-key'] || ''))
        ) {
          findings.push(
            `workflow "${relativePath}" job "${jobId}" configure-aws-credentials uses static AWS keys`
          );
        }
      }
    }
  }
  const oidcModuleText = readText(
    root,
    'infrastructure/modules/iam-oidc/main.tf',
    overrides
  );
  const oidcProvider = Boolean(
    oidcModuleText &&
    oidcModuleText.includes('token.actions.githubusercontent.com')
  );
  if (!oidcProvider) {
    findings.push(
      'infrastructure/modules/iam-oidc must define the GitHub OIDC provider (token.actions.githubusercontent.com)'
    );
  }
  return {
    ok: findings.length === 0,
    findings: [...new Set(findings)],
    workflowsScanned,
    oidcSteps,
    oidcProvider,
  };
}

export function auditSecretRotation({
  inventory,
  input,
  now = new Date(),
  environment,
  approveForceProduction = false,
  root = process.cwd(),
  overrides = {},
} = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return {
      kind: AUDIT_KIND,
      verdict: 'FAIL',
      checks: {},
      errors: ['now must be a valid date'],
    };
  }
  const errors = [];
  const inventoryErrors = validateInventory(inventory);
  errors.push(...inventoryErrors);
  const env = environment || input?.environment || 'staging';
  if (!VALID_ENVIRONMENTS.includes(env)) {
    errors.push('environment must be staging or production');
  }
  const metadata = isPlainObject(input?.secretMetadata)
    ? input.secretMetadata
    : {};
  const secretAudit = auditSecrets({
    inventory,
    metadata,
    environment: env,
    now: nowDate,
  });
  errors.push(...secretAudit.errors);
  const approve =
    approveForceProduction || input?.approveForceProduction === true;
  const taskResult = evaluateTasksAfterRotation({
    tasks: input?.tasks,
    latestRotationAt: secretAudit.latestRotationAt,
    environment: env,
    approveForceProduction: approve,
  });
  errors.push(...taskResult.errors);
  const alerts = [...secretAudit.alerts, ...taskResult.alerts];
  const ci = auditCiCredentials({ root, overrides });
  if (!ci.ok) {
    errors.push(...ci.findings.map((finding) => `ci-credentials: ${finding}`));
  }
  const checks = {
    inventory: inventoryErrors.length === 0,
    rotationDates: secretAudit.rotationErrors.length === 0,
    secretsNotExpired: secretAudit.expiryErrors.length === 0,
    tasksAfterRotation:
      taskResult.errors.length === 0 && taskResult.stale.length === 0,
    ciCredentials: ci.ok,
  };
  const uniqueErrors = [...new Set(errors)];
  return {
    kind: AUDIT_KIND,
    change: 'cd-stage11-secret-rotation-audit',
    generatedAt: nowDate.toISOString(),
    environment: env,
    verdict: uniqueErrors.length === 0 ? 'PASS' : 'FAIL',
    checks,
    latestRotationAt: secretAudit.latestRotationAt,
    secrets: secretAudit.results,
    expiryAlerts: secretAudit.alerts,
    alerts,
    tasks: {
      checked: taskResult.checked,
      stale: taskResult.stale,
    },
    forceNewDeployment: taskResult.forceNewDeployment,
    requiresApproval: taskResult.requiresApproval,
    ciCredentials: {
      ok: ci.ok,
      workflowsScanned: ci.workflowsScanned,
      oidcSteps: ci.oidcSteps,
      oidcProvider: ci.oidcProvider,
      findings: ci.findings,
    },
    errors: uniqueErrors,
  };
}

function checkWorkflow(workflowText, inventory) {
  const errors = [];
  if (typeof workflowText !== 'string') {
    return ['workflow file is missing'];
  }
  let doc;
  try {
    doc = parseYaml(workflowText);
  } catch {
    return ['workflow file is not valid YAML'];
  }
  const job = doc?.jobs?.[inventory?.workflow?.job];
  if (!isPlainObject(job)) {
    return [`workflow must define job ${inventory?.workflow?.job}`];
  }
  const flag =
    inventory?.workflow?.enabledFlag || 'SECRET_ROTATION_AUDIT_ENABLED';
  if (String(job.if || '').trim() !== `vars.${flag} == 'true'`) {
    errors.push(`workflow job must be gated by vars.${flag} == 'true'`);
  }
  if (job.permissions?.['id-token'] !== 'write') {
    errors.push('workflow job must request id-token: write (OIDC)');
  }
  const steps = Array.isArray(job.steps) ? job.steps : [];
  const runText = steps.map((step) => String(step?.run || '')).join('\n');
  const harden = steps.find((step) =>
    String(step?.uses || '').startsWith('step-security/harden-runner@')
  );
  if (
    !harden ||
    !harden.uses.includes('1d88384fd173af6ecb012dfd0264a306b711241a')
  ) {
    errors.push('workflow must use pinned step-security/harden-runner');
  }
  const checkout = steps.find((step) =>
    String(step?.uses || '').startsWith('actions/checkout@')
  );
  if (
    !checkout ||
    !checkout.uses.includes('fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09')
  ) {
    errors.push('workflow must use pinned actions/checkout');
  }
  if (
    !steps.some(
      (step) => String(step?.uses || '') === './.github/actions/setup-monorepo'
    )
  ) {
    errors.push('workflow must use ./.github/actions/setup-monorepo');
  }
  const awsStep = steps.find((step) =>
    String(step?.uses || '').startsWith(
      'aws-actions/configure-aws-credentials@'
    )
  );
  if (
    !awsStep ||
    !String(awsStep.with?.['role-to-assume'] || '').includes(
      'vars.AWS_ROLE_ARN'
    )
  ) {
    errors.push(
      'workflow must configure AWS credentials with OIDC role-to-assume vars.AWS_ROLE_ARN'
    );
  }
  if (
    !runText.includes('node scripts/ci/secret-rotation-audit.mjs audit') ||
    !runText.includes('--input') ||
    !runText.includes('config/secret-rotation.inventory.json') ||
    !runText.includes('secretMetadata') ||
    !runText.includes('aws ecs update-service') ||
    !runText.includes('--force-new-deployment') ||
    !runText.includes('--approve-force-production') ||
    !runText.includes('secret-rotation-audit-report.json')
  ) {
    errors.push(
      'workflow must collect ECS tasks/secrets, run audit, and force new deployment when stale'
    );
  }
  for (const requiredVar of inventory?.workflow?.requiredVars || []) {
    if (!runText.includes(requiredVar) && !workflowText.includes(requiredVar)) {
      errors.push(`workflow must reference required var ${requiredVar}`);
    }
  }
  const upload = steps.find(
    (step) =>
      String(step?.uses || '').startsWith('actions/upload-artifact@') &&
      String(step?.with?.name || '').includes(
        'evidence-secret-rotation-audit-${{ github.run_id }}'
      )
  );
  if (
    !upload ||
    upload.if !== 'always()' ||
    upload.with?.['retention-days'] !== 90
  ) {
    errors.push(
      'workflow must upload evidence-secret-rotation-audit-<run_id> with if: always() and 90 days'
    );
  }
  return errors;
}

export function verifySecretRotationAudit({
  inventory,
  root = process.cwd(),
  now = new Date(),
  overrides = {},
} = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return {
      kind: VERIFY_KIND,
      verdict: 'FAIL',
      checks: {},
      errors: ['now must be a valid date'],
    };
  }
  const text = (relativePath) => readText(root, relativePath, overrides);
  const errors = [];
  const checks = {};

  const inventoryErrors = validateInventory(inventory);
  checks.inventory = inventoryErrors.length === 0;
  errors.push(...inventoryErrors);

  const expiryOk = Boolean(
    inventory &&
    inventory.expiryAlert?.enabled === true &&
    Array.isArray(inventory.secrets) &&
    inventory.secrets.length > 0 &&
    inventory.secrets.every(
      (secret) =>
        secret?.expiryAlert?.enabled === true &&
        Number(secret?.expiryAlert?.windowDaysBefore) > 0 &&
        nonEmptyString(secret?.expiryAlert?.channel)
    )
  );
  checks.expiryAlerts = expiryOk;
  if (!expiryOk) {
    errors.push(
      'every secret must define an enabled expiryAlert with windowDaysBefore and channel'
    );
  }

  const workflowText = text(inventory?.workflow?.path ?? '');
  const workflowErrors = checkWorkflow(workflowText, inventory);
  checks.workflow = workflowErrors.length === 0;
  errors.push(...workflowErrors);

  const deployText = text('.github/workflows/deploy.yml');
  checks.notInDeploy = Boolean(
    deployText &&
    !/^ {2}cd-stage11-secret-rotation-audit:/m.test(deployText) &&
    !/^ {2}secret-rotation-audit:/m.test(deployText)
  );
  if (!checks.notInDeploy) {
    errors.push(
      'deploy.yml must not define cd-stage11-secret-rotation-audit (excluded from aggregator)'
    );
  }

  const ci = auditCiCredentials({ root, overrides });
  checks.ciCredentials = ci.ok;
  if (!ci.ok) {
    errors.push(...ci.findings.map((finding) => `ci-credentials: ${finding}`));
  }

  const fixtureText = text(inventory?.verification?.sampleStagingInput ?? '');
  let stagingFixtureOk = false;
  if (fixtureText) {
    try {
      const fixture = JSON.parse(fixtureText);
      stagingFixtureOk = Boolean(
        fixture &&
        fixture.environment === 'staging' &&
        Array.isArray(fixture.tasks) &&
        fixture.tasks.length > 0 &&
        isPlainObject(fixture.secretMetadata)
      );
    } catch {
      stagingFixtureOk = false;
    }
  }
  checks.stagingFixture = stagingFixtureOk;
  if (!stagingFixtureOk) {
    errors.push(
      'sample staging audit fixture must define environment staging, tasks and secretMetadata'
    );
  }

  const docText = text(inventory?.documentation?.doc ?? '');
  const docOk = Boolean(
    docText &&
    /ECS/i.test(docText) &&
    /Secrets Manager/i.test(docText) &&
    /SSM|Parameter Store/i.test(docText) &&
    /class|clase/i.test(docText) &&
    /max age|antigüedad|antiguedad/i.test(docText) &&
    /last rotation|ultima rotacion|última rotación/i.test(docText) &&
    /expiry alert|alerta de expiracion|alerta de expiración/i.test(docText) &&
    /started after|iniciadas después|arrancaron después|arrancaron despues/i.test(
      docText
    ) &&
    /force-new-deployment/i.test(docText) &&
    /production/i.test(docText) &&
    /approval|aprobaci/i.test(docText) &&
    /OIDC/i.test(docText) &&
    /long-lived|larga duracion|larga duración/i.test(docText) &&
    /Vault/i.test(docText) &&
    /BLOCKING/.test(docText) &&
    /separate workflow|workflow separado|excluido/i.test(docText) &&
    /unverified|no se ejecut|no ejecutad|pendiente/i.test(docText) &&
    docText.includes('secret-rotation.inventory.json') &&
    docText.includes('secret-rotation-audit.yml')
  );
  checks.documentation = docOk;
  if (!docOk) {
    errors.push(
      'doc must document ECS/Secrets Manager, classes, max age, last rotation, expiry alert, tasks after rotation, force deployment/approval, OIDC/no long-lived creds and staging status'
    );
  }

  const traceText = text(inventory?.documentation?.traceability ?? '');
  checks.traceability = Boolean(
    traceText &&
    traceText.includes('cd-stage11-secret-rotation-audit') &&
    /secret-rotation\.inventory\.json/.test(traceText)
  );
  if (!checks.traceability) {
    errors.push(
      'traceability must reference cd-stage11-secret-rotation-audit and the inventory config'
    );
  }

  const pipelineText = text('docs/ci-cd/ci-cd-pipeline-empresarial.md');
  checks.pipeline = Boolean(
    pipelineText && pipelineText.includes(PIPELINE_MARK)
  );
  if (!checks.pipeline) {
    errors.push(`pipeline doc must mark ${PIPELINE_MARK}`);
  }

  const uniqueErrors = [...new Set(errors)];
  return {
    kind: VERIFY_KIND,
    change: 'cd-stage11-secret-rotation-audit',
    generatedAt: nowDate.toISOString(),
    verdict: uniqueErrors.length === 0 ? 'PASS' : 'FAIL',
    checks,
    ciCredentials: {
      ok: ci.ok,
      workflowsScanned: ci.workflowsScanned,
      oidcSteps: ci.oidcSteps,
      oidcProvider: ci.oidcProvider,
      findings: ci.findings,
    },
    errors: uniqueErrors,
  };
}

function runVerify(args, nowDate) {
  const inventoryPath = args.inventory || DEFAULT_INVENTORY_PATH;
  let inventory;
  try {
    inventory = readJson(inventoryPath, 'inventory');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const report = verifySecretRotationAudit({
    inventory,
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
    `Secret rotation audit setup ${report.verdict} (${report.errors.length} error(s))`
  );
  return report.verdict === 'PASS' ? 0 : 1;
}

function runAudit(args, nowDate) {
  if (!nonEmptyString(args.input)) {
    console.error(
      'Usage: secret-rotation-audit.mjs audit --input <json> [--inventory path] [--environment staging|production] [--approve-force-production] [--now ISO] [--out path]'
    );
    return 2;
  }
  const inventoryPath = args.inventory || DEFAULT_INVENTORY_PATH;
  let inventory;
  let input;
  try {
    inventory = readJson(inventoryPath, 'inventory');
    input = readJson(args.input, 'input');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  if (
    args.environment !== undefined &&
    !VALID_ENVIRONMENTS.includes(args.environment)
  ) {
    console.error(`Invalid --environment value: ${args.environment}`);
    return 2;
  }
  const report = auditSecretRotation({
    inventory,
    input,
    now: nowDate,
    environment: args.environment,
    approveForceProduction: args['approve-force-production'] === true,
    root: process.cwd(),
  });
  try {
    writeJson(args.out || DEFAULT_AUDIT_OUT_PATH, report);
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  console.log(
    `Secret rotation audit ${report.verdict} (${report.errors.length} error(s))`
  );
  return report.verdict === 'PASS' ? 0 : 1;
}

function main(argv) {
  const [subcommand, ...rest] = argv;
  const args = parseArgs(rest);
  const nowDate = args.now ? parseDate(args.now) : new Date();
  if (args.now && !nowDate) {
    console.error(`Invalid --now value: ${args.now}`);
    return 2;
  }
  if (subcommand === 'verify') return runVerify(args, nowDate);
  if (subcommand === 'audit') return runAudit(args, nowDate);
  console.error('Usage: secret-rotation-audit.mjs <verify|audit> [options]');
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
