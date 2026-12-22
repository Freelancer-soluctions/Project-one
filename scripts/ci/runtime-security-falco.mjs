#!/usr/bin/env node

// ============================================================================
// runtime-security-falco.mjs — Runtime security Falco (Stage 11,
// change `cd-stage11-runtime-security-falco`).
// Plataforma actual ECS Fargate: Falco modern eBPF es N/A (sin kernel/BTF/caps),
// verdict conditional-ADVISORY. Skip condicional con BTF_AVAILABLE.
// ============================================================================
// Subcomandos:
//   verify [--config config/runtime-security-falco.json] [--now ISO] [--out]
//     Valida la configuracion (spike de plataforma, driver modern_ebpf >=5.8 +
//     BTF/ring buffer, caps requeridas, verificacion BTF con bpftool, tuning de
//     reglas ruidosas, routing al canal RESPONSE, skip condicional BTF_AVAILABLE)
//     y los assets reales (Helm values, script BTF, incident-response, docs,
//     deploy.yml, pipeline).
//   activation --btf-available <true|false> [--out]
//     Evalua el skip path: BTF_AVAILABLE != true => SKIPPED (no fallo).
//
// Exit: 0 PASS/SKIPPED/OK; 1 FAIL; 2 uso/lectura/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';

export const REPORT_KIND = 'stage11-runtime-security-falco';
export const ACTIVATION_KIND = 'stage11-runtime-security-falco-activation';
export const DEFAULT_CONFIG_PATH = 'config/runtime-security-falco.json';
export const DEFAULT_OUT_PATH =
  'stage11-reports/runtime-security-falco-verify.json';
export const DEFAULT_ACTIVATION_OUT_PATH =
  'stage11-reports/runtime-security-falco-activation.json';
export const REQUIRED_CAPABILITIES = [
  'CAP_SYS_BPF',
  'CAP_SYS_PERFMON',
  'CAP_SYS_RESOURCE',
  'CAP_SYS_PTRACE',
];
export const REQUIRED_KUBERNETES_CAPS = [
  'BPF',
  'PERFMON',
  'SYS_RESOURCE',
  'SYS_PTRACE',
];
export const REQUIRED_TUNED_RULES = [
  'Read sensitive file untrusted',
  'Write below etc',
  'Run shell untrusted',
  'Create Hardlink to Sensitive File',
];
export const BTF_STATUS = 'unverified-pending-real-node';
export const BTF_RESULT = 'not-run-on-fargate';
export const STAGE11_AGGREGATOR_REGISTRATION = {
  mode: 'stage11-monitoring',
  root: 'stage11-complete',
  job: 'cd-stage11-runtime-security-falco',
  conditionalSkip: {
    flag: 'BTF_AVAILABLE',
    skipWhen: "BTF_AVAILABLE != 'true'",
  },
  owner: 'ci-stage11-aggregator-topology',
};
export const PIPELINE_MARK =
  'cd-stage11-runtime-security-falco [ADVISORY, N/A Fargate] (exists)';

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

function sameStringArray(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right)) return false;
  if (left.length !== right.length) return false;
  return left.every((value, index) => value === right[index]);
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

function readJsonFile(root, relativePath) {
  const text = readText(root, relativePath);
  if (!text) return null;
  try {
    return JSON.parse(text);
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

function sameRegistration(value) {
  return (
    isPlainObject(value) &&
    value.mode === STAGE11_AGGREGATOR_REGISTRATION.mode &&
    value.root === STAGE11_AGGREGATOR_REGISTRATION.root &&
    value.job === STAGE11_AGGREGATOR_REGISTRATION.job &&
    value.owner === STAGE11_AGGREGATOR_REGISTRATION.owner &&
    isPlainObject(value.conditionalSkip) &&
    value.conditionalSkip.flag ===
      STAGE11_AGGREGATOR_REGISTRATION.conditionalSkip.flag &&
    value.conditionalSkip.skipWhen ===
      STAGE11_AGGREGATOR_REGISTRATION.conditionalSkip.skipWhen
  );
}

function validatePlatform(platform, errors) {
  if (!isPlainObject(platform)) {
    errors.push('platform is required');
    return;
  }
  if (platform.current !== 'ecs-fargate') {
    errors.push('platform.current must be ecs-fargate (spike decision 1.1)');
  }
  if (platform.supportsEBPF !== false) {
    errors.push('platform.supportsEBPF must be false on ECS Fargate');
  }
  if (platform.decision !== 'reclassified-conditional-advisory') {
    errors.push('platform.decision must be reclassified-conditional-advisory');
  }
  if (platform.adr !== 'ADR-003') {
    errors.push('platform.adr must be ADR-003');
  }
  if (!nonEmptyString(platform.naRule)) {
    errors.push('platform.naRule is required');
  }
  if (!nonEmptyString(platform.spikeDecision)) {
    errors.push('platform.spikeDecision is required');
  }
  if (!nonEmptyString(platform.futurePlatform)) {
    errors.push('platform.futurePlatform is required');
  }
  if (!nonEmptyString(platform.note)) {
    errors.push('platform.note is required');
  }
}

function validateDriver(driver, errors) {
  if (!isPlainObject(driver)) {
    errors.push('driver is required');
    return;
  }
  if (driver.kind !== 'modern_ebpf') {
    errors.push('driver.kind must be modern_ebpf (ADR-001)');
  }
  if (driver.kernelMinVersion !== '5.8') {
    errors.push('driver.kernelMinVersion must be 5.8');
  }
  if (!sameStringArray(driver.requires, ['BTF', 'BPF ring buffer'])) {
    errors.push('driver.requires must be BTF, BPF ring buffer');
  }
  if (driver.legacyKmod !== false) {
    errors.push('driver.legacyKmod must be false (legacy module not viable)');
  }
  if (driver.adr !== 'ADR-001') {
    errors.push('driver.adr must be ADR-001');
  }
}

function validateCapabilities(capabilities, errors) {
  if (!isPlainObject(capabilities)) {
    errors.push('capabilities is required');
    return;
  }
  if (!sameStringArray(capabilities.required, REQUIRED_CAPABILITIES)) {
    errors.push(
      `capabilities.required must be ${REQUIRED_CAPABILITIES.join(', ')}`
    );
  }
  if (
    !sameStringArray(capabilities.kubernetesNames, REQUIRED_KUBERNETES_CAPS)
  ) {
    errors.push(
      `capabilities.kubernetesNames must be ${REQUIRED_KUBERNETES_CAPS.join(', ')}`
    );
  }
  if (capabilities.leastPrivileged !== true) {
    errors.push('capabilities.leastPrivileged must be true');
  }
}

function validateBtfVerification(btf, errors) {
  if (!isPlainObject(btf)) {
    errors.push('btfVerification is required');
    return;
  }
  if (btf.tool !== 'bpftool') {
    errors.push('btfVerification.tool must be bpftool');
  }
  if (!String(btf.command || '').includes('bpftool')) {
    errors.push('btfVerification.command must use bpftool');
  }
  if (btf.path !== '/sys/kernel/btf/vmlinux') {
    errors.push('btfVerification.path must be /sys/kernel/btf/vmlinux');
  }
  if (!sameStringArray(btf.checks, ['BTF', 'BPF ring buffer'])) {
    errors.push('btfVerification.checks must be BTF, BPF ring buffer');
  }
  if (btf.status !== BTF_STATUS) {
    errors.push(
      `btfVerification.status must be ${BTF_STATUS} (not verified on a real node)`
    );
  }
  if (btf.result !== BTF_RESULT) {
    errors.push(
      `btfVerification.result must be ${BTF_RESULT} (ECS Fargate: no real node)`
    );
  }
  if (btf.script !== 'deploy/security/falco/check-btf.sh') {
    errors.push(
      'btfVerification.script must be deploy/security/falco/check-btf.sh'
    );
  }
  if (!nonEmptyString(btf.note)) {
    errors.push('btfVerification.note is required');
  }
}

function validateTuning(tuning, errors) {
  if (!isPlainObject(tuning)) {
    errors.push('tuning is required');
    return;
  }
  if (tuning.status !== 'unverified-pending-live-cluster') {
    errors.push(
      'tuning.status must be unverified-pending-live-cluster (no live cluster)'
    );
  }
  if (
    typeof tuning.maxAlertsPerHour !== 'number' ||
    tuning.maxAlertsPerHour <= 0
  ) {
    errors.push('tuning.maxAlertsPerHour must be a positive number');
  }
  if (!nonEmptyString(tuning.outputPriority)) {
    errors.push('tuning.outputPriority is required');
  }
  if (!sameStringArray(tuning.tunedRules, REQUIRED_TUNED_RULES)) {
    errors.push(`tuning.tunedRules must be ${REQUIRED_TUNED_RULES.join(', ')}`);
  }
  const rateLimit = tuning.rateLimit;
  if (!isPlainObject(rateLimit)) {
    errors.push('tuning.rateLimit is required');
  } else {
    if (
      typeof rateLimit.maxPerMinute !== 'number' ||
      rateLimit.maxPerMinute <= 0
    ) {
      errors.push('tuning.rateLimit.maxPerMinute must be positive');
    }
    if (typeof rateLimit.burst !== 'number' || rateLimit.burst <= 0) {
      errors.push('tuning.rateLimit.burst must be positive');
    }
  }
  if (!nonEmptyString(tuning.note)) {
    errors.push('tuning.note is required');
  }
}

function validateAlertRouting(routing, errors) {
  if (!isPlainObject(routing)) {
    errors.push('alertRouting is required');
    return;
  }
  if (routing.channel !== 'RESPONSE') {
    errors.push('alertRouting.channel must be RESPONSE');
  }
  if (routing.target !== 'incident-response-alerting') {
    errors.push('alertRouting.target must be incident-response-alerting');
  }
  if (routing.provider !== 'falcosidekick') {
    errors.push('alertRouting.provider must be falcosidekick');
  }
  if (routing.output !== 'aws-sns') {
    errors.push('alertRouting.output must be aws-sns');
  }
  if (routing.snsTopicNamePattern !== 'project-one-{environment}-alerts') {
    errors.push(
      'alertRouting.snsTopicNamePattern must be project-one-{environment}-alerts'
    );
  }
  if (routing.snsTopicArnEnv !== 'INCIDENT_RESPONSE_SNS_TOPIC_ARN') {
    errors.push(
      'alertRouting.snsTopicArnEnv must be INCIDENT_RESPONSE_SNS_TOPIC_ARN'
    );
  }
  if (routing.runbook !== 'docs/runbooks/incidents/falco.md') {
    errors.push(
      'alertRouting.runbook must be docs/runbooks/incidents/falco.md'
    );
  }
  if (routing.severityDefault !== 'SEV1') {
    errors.push('alertRouting.severityDefault must be SEV1');
  }
  if (routing.adr !== 'ADR-004') {
    errors.push('alertRouting.adr must be ADR-004');
  }
  if (!nonEmptyString(routing.note)) {
    errors.push('alertRouting.note is required');
  }
}

export function validateConfig(config) {
  const errors = [];
  if (!isPlainObject(config)) {
    return ['config must be an object'];
  }
  if (config.change !== 'cd-stage11-runtime-security-falco') {
    errors.push('change must be cd-stage11-runtime-security-falco');
  }
  if (config.verdict !== 'conditional-ADVISORY') {
    errors.push('verdict must be conditional-ADVISORY (N/A on ECS Fargate)');
  }
  validatePlatform(config.platform, errors);
  validateDriver(config.driver, errors);
  validateCapabilities(config.capabilities, errors);
  const skip = config.conditionalSkip;
  if (!isPlainObject(skip)) {
    errors.push('conditionalSkip is required');
  } else {
    if (skip.flag !== 'BTF_AVAILABLE') {
      errors.push('conditionalSkip.flag must be BTF_AVAILABLE');
    }
    if (skip.skipWhen !== "BTF_AVAILABLE != 'true'") {
      errors.push("conditionalSkip.skipWhen must be BTF_AVAILABLE != 'true'");
    }
    if (skip.owner !== 'ci-stage11-aggregator-topology') {
      errors.push(
        'conditionalSkip.owner must be ci-stage11-aggregator-topology'
      );
    }
    if (!nonEmptyString(skip.note)) {
      errors.push('conditionalSkip.note is required');
    }
  }
  validateBtfVerification(config.btfVerification, errors);
  const deployment = config.deployment;
  if (!isPlainObject(deployment)) {
    errors.push('deployment is required');
  } else {
    if (deployment.kind !== 'DaemonSet') {
      errors.push('deployment.kind must be DaemonSet');
    }
    if (deployment.chart !== 'falcosecurity/falco') {
      errors.push('deployment.chart must be falcosecurity/falco');
    }
    if (deployment.values !== 'deploy/security/falco/falco-values.yaml') {
      errors.push(
        'deployment.values must be deploy/security/falco/falco-values.yaml'
      );
    }
    if (deployment.applied !== false) {
      errors.push('deployment.applied must be false (not applied on Fargate)');
    }
    if (!nonEmptyString(deployment.status)) {
      errors.push('deployment.status is required');
    }
    if (!nonEmptyString(deployment.namespace)) {
      errors.push('deployment.namespace is required');
    }
    if (!nonEmptyString(deployment.note)) {
      errors.push('deployment.note is required');
    }
  }
  validateTuning(config.tuning, errors);
  validateAlertRouting(config.alertRouting, errors);
  const verification = config.verification;
  if (!isPlainObject(verification)) {
    errors.push('verification is required');
  } else {
    if (verification.script !== 'scripts/ci/runtime-security-falco.mjs') {
      errors.push(
        'verification.script must be scripts/ci/runtime-security-falco.mjs'
      );
    }
    if (verification.deployJob !== 'cd-stage11-runtime-security-falco') {
      errors.push(
        'verification.deployJob must be cd-stage11-runtime-security-falco'
      );
    }
    if (
      verification.artifact !==
      'evidence-stage11-runtime-security-falco-<run_id>'
    ) {
      errors.push(
        'verification.artifact must be evidence-stage11-runtime-security-falco-<run_id>'
      );
    }
    if (verification.workflow !== '.github/workflows/deploy.yml') {
      errors.push('verification.workflow must be .github/workflows/deploy.yml');
    }
  }
  const documentation = config.documentation;
  if (
    !isPlainObject(documentation) ||
    !nonEmptyString(documentation.doc) ||
    !nonEmptyString(documentation.traceability) ||
    !nonEmptyString(documentation.design)
  ) {
    errors.push('documentation must define doc, traceability and design paths');
  }
  if (!sameRegistration(config.aggregatorRegistration)) {
    errors.push(
      'aggregatorRegistration must match STAGE11_AGGREGATOR_REGISTRATION'
    );
  }
  return errors;
}

/**
 * Evalua el skip path condicional por BTF_AVAILABLE.
 *
 * @param {{ btfAvailable?: string | boolean | null }} [input]
 */
export function evaluateActivation({ btfAvailable } = {}) {
  const active =
    btfAvailable === true ||
    (typeof btfAvailable === 'string' &&
      btfAvailable.trim().toLowerCase() === 'true');
  if (active) {
    return {
      kind: ACTIVATION_KIND,
      verdict: 'PASS',
      active: true,
      skipped: false,
      reason: 'btf-available',
    };
  }
  return {
    kind: ACTIVATION_KIND,
    verdict: 'SKIPPED',
    active: false,
    skipped: true,
    reason: 'btf-absent',
  };
}

/**
 * Evalua si el volumen de alertas es aceptable (task 1.4).
 *
 * @param {{ alertsPerHour?: number, maxAlertsPerHour?: number }} [input]
 */
export function evaluateAlertVolume({ alertsPerHour, maxAlertsPerHour } = {}) {
  if (
    typeof alertsPerHour !== 'number' ||
    !Number.isFinite(alertsPerHour) ||
    alertsPerHour < 0
  ) {
    return { acceptable: false, reason: 'invalid-alerts-per-hour' };
  }
  if (
    typeof maxAlertsPerHour !== 'number' ||
    !Number.isFinite(maxAlertsPerHour) ||
    maxAlertsPerHour <= 0
  ) {
    return { acceptable: false, reason: 'invalid-max-alerts-per-hour' };
  }
  return {
    acceptable: alertsPerHour <= maxAlertsPerHour,
    alertsPerHour,
    maxAlertsPerHour,
    reason:
      alertsPerHour <= maxAlertsPerHour
        ? 'within-threshold'
        : 'alert-volume-exceeded',
  };
}

function checkDeployJob(deployText) {
  if (typeof deployText !== 'string') return false;
  const jobIndex = deployText.search(
    /^ {2}cd-stage11-runtime-security-falco:/m
  );
  if (jobIndex < 0) return false;
  const jobText = deployText.slice(jobIndex);
  const nextJob = jobText.slice(1).search(/^ {2}[a-zA-Z0-9_-]+:/m);
  const block = nextJob >= 0 ? jobText.slice(0, nextJob + 1) : jobText;
  return (
    /if:\s*success\(\)\s*&&\s*vars\.BTF_AVAILABLE == 'true'/.test(block) &&
    /scripts\/ci\/runtime-security-falco\.mjs verify/.test(block) &&
    block.includes(
      'evidence-stage11-runtime-security-falco-${{ github.run_id }}'
    ) &&
    /retention-days:\s*90/.test(block)
  );
}

function checkValuesManifest(valuesText) {
  if (typeof valuesText !== 'string') return false;
  return (
    /kind:\s*modern_ebpf/.test(valuesText) &&
    /leastPrivileged:\s*true/.test(valuesText) &&
    /privileged:\s*false/.test(valuesText) &&
    REQUIRED_KUBERNETES_CAPS.every((cap) =>
      new RegExp(`-\\s*${cap}\\b`).test(valuesText)
    ) &&
    /customRules:/.test(valuesText) &&
    REQUIRED_TUNED_RULES.every((rule) => valuesText.includes(rule)) &&
    /override:/.test(valuesText) &&
    /priority:\s*notice/.test(valuesText) &&
    /falcosidekick:/.test(valuesText) &&
    /enabled:\s*true/.test(valuesText) &&
    /sns:/.test(valuesText) &&
    /topicarn:/.test(valuesText) &&
    valuesText.includes('INCIDENT_RESPONSE_SNS_TOPIC_ARN')
  );
}

function checkBtfScript(scriptText) {
  if (typeof scriptText !== 'string') return false;
  return (
    /bpftool/.test(scriptText) &&
    scriptText.includes('/sys/kernel/btf/vmlinux') &&
    /ring[ _-]?buf/i.test(scriptText) &&
    /FALCO_BTF_AVAILABLE=false/.test(scriptText) &&
    /FALCO_BTF_AVAILABLE=true/.test(scriptText)
  );
}

export function verifyRuntimeSecurityFalco({
  config,
  root = process.cwd(),
  now = new Date(),
  overrides = {},
} = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return {
      kind: REPORT_KIND,
      verdict: 'FAIL',
      checks: {},
      errors: ['now must be a valid date'],
    };
  }
  const text = (relativePath) => readText(root, relativePath, overrides);
  const errors = [];
  const checks = {};

  const configErrors = validateConfig(config);
  checks.config = configErrors.length === 0;
  errors.push(...configErrors);

  const designText = text(config?.documentation?.design ?? '');
  const designOk = Boolean(
    designText &&
    /ECS Fargate/i.test(designText) &&
    /N\/A/.test(designText) &&
    /conditional-ADVISORY/i.test(designText) &&
    /BTF_AVAILABLE/.test(designText) &&
    /bpftool/.test(designText) &&
    /RESPONSE/.test(designText)
  );
  checks.designDecision = designOk;
  if (!designOk) {
    errors.push(
      'design.md must record the ECS Fargate N/A decision, conditional-ADVISORY, BTF_AVAILABLE, bpftool and RESPONSE routing'
    );
  }

  const valuesText = text(config?.deployment?.values ?? '');
  const valuesOk = checkValuesManifest(valuesText);
  checks.valuesManifest = valuesOk;
  if (!valuesOk) {
    errors.push(
      'falco-values.yaml must define modern_ebpf, leastPrivileged, the four capabilities, tuned rules and Falcosidekick SNS routing'
    );
  }

  const btfScriptText = text(config?.btfVerification?.script ?? '');
  const btfScriptOk = checkBtfScript(btfScriptText);
  checks.btfScript = btfScriptOk;
  if (!btfScriptOk) {
    errors.push(
      'deploy/security/falco/check-btf.sh must verify /sys/kernel/btf/vmlinux and bpftool BTF + ring buffer support'
    );
  }

  const incidentConfig = readJsonFile(
    root,
    'config/incident-response-alerting.json'
  );
  const falcoRunbook =
    Array.isArray(incidentConfig?.runbooks) &&
    incidentConfig.runbooks.some(
      (entry) =>
        entry.alert === 'falco' &&
        entry.file === 'docs/runbooks/incidents/falco.md'
    );
  const runbookText = text(config?.alertRouting?.runbook ?? '');
  checks.alertRouting = Boolean(
    falcoRunbook &&
    runbookText &&
    /Falco/i.test(runbookText) &&
    /SEV1/.test(runbookText) &&
    config?.alertRouting?.channel === 'RESPONSE' &&
    valuesText &&
    /falcosidekick:/.test(valuesText) &&
    /sns:/.test(valuesText) &&
    valuesText.includes('INCIDENT_RESPONSE_SNS_TOPIC_ARN')
  );
  if (!checks.alertRouting) {
    errors.push(
      'Falco alerts must route to RESPONSE (incident-response SNS topic + falco runbook SEV1)'
    );
  }

  const volumeWithin = evaluateAlertVolume({
    alertsPerHour: (config?.tuning?.maxAlertsPerHour ?? 0) / 2,
    maxAlertsPerHour: config?.tuning?.maxAlertsPerHour,
  });
  const volumeExceeded = evaluateAlertVolume({
    alertsPerHour: (config?.tuning?.maxAlertsPerHour ?? 0) + 1,
    maxAlertsPerHour: config?.tuning?.maxAlertsPerHour,
  });
  checks.tuning = Boolean(
    valuesText &&
    /customRules:/.test(valuesText) &&
    /override:/.test(valuesText) &&
    REQUIRED_TUNED_RULES.every((rule) => valuesText.includes(rule)) &&
    volumeWithin.acceptable === true &&
    volumeExceeded.acceptable === false
  );
  if (!checks.tuning) {
    errors.push(
      'noisy rule tuning and alert volume evaluation must accept within-threshold volume and reject over-threshold volume'
    );
  }

  const docText = text(config?.documentation?.doc ?? '');
  const docOk = Boolean(
    docText &&
    /ECS Fargate/i.test(docText) &&
    /N\/A/.test(docText) &&
    /conditional-ADVISORY/i.test(docText) &&
    /modern eBPF/i.test(docText) &&
    /5\.8/.test(docText) &&
    /bpftool/.test(docText) &&
    docText.includes('/sys/kernel/btf/vmlinux') &&
    /CAP_SYS_BPF/.test(docText) &&
    /CAP_SYS_PERFMON/.test(docText) &&
    /CAP_SYS_RESOURCE/.test(docText) &&
    /CAP_SYS_PTRACE/.test(docText) &&
    /tuning|ruidos/i.test(docText) &&
    /unverified|sin verificar|pendiente/i.test(docText) &&
    /RESPONSE/.test(docText) &&
    /docs\/runbooks\/incidents\/falco\.md/.test(docText) &&
    /BTF_AVAILABLE/.test(docText) &&
    /skip|salta/i.test(docText) &&
    /not run|no ejecutad|no se ejecut/i.test(docText)
  );
  checks.documentation = docOk;
  if (!docOk) {
    errors.push(
      'doc must document ECS Fargate N/A (conditional-ADVISORY), modern eBPF >=5.8/BTF/bpftool, caps, tuning (unverified), RESPONSE routing and BTF_AVAILABLE skip'
    );
  }

  const traceText = text(config?.documentation?.traceability ?? '');
  checks.traceability = Boolean(
    traceText &&
    traceText.includes('cd-stage11-runtime-security-falco') &&
    /runtime-security-falco\.json/.test(traceText)
  );
  if (!checks.traceability) {
    errors.push(
      'traceability must reference cd-stage11-runtime-security-falco and the config'
    );
  }

  const pipelineText = text('docs/ci-cd/ci-cd-pipeline-empresarial.md');
  checks.pipeline = Boolean(
    pipelineText && pipelineText.includes(PIPELINE_MARK)
  );
  if (!checks.pipeline) {
    errors.push(`pipeline doc must mark ${PIPELINE_MARK}`);
  }

  const deployText = text('.github/workflows/deploy.yml');
  checks.deployJob = checkDeployJob(deployText);
  if (!checks.deployJob) {
    errors.push(
      'deploy.yml must define cd-stage11-runtime-security-falco with BTF_AVAILABLE skip, verify script and 90d artifact'
    );
  }

  const activationAvailable = evaluateActivation({ btfAvailable: 'true' });
  const activationAbsent = evaluateActivation({ btfAvailable: 'false' });
  checks.skipPath =
    activationAvailable.verdict === 'PASS' &&
    activationAvailable.active === true &&
    activationAbsent.verdict === 'SKIPPED' &&
    activationAbsent.skipped === true;
  if (!checks.skipPath) {
    errors.push('skip path must be SKIPPED when BTF_AVAILABLE is not true');
  }

  checks.aggregatorRegistration = sameRegistration(
    config?.aggregatorRegistration
  );
  if (!checks.aggregatorRegistration) {
    errors.push(
      'aggregatorRegistration must match STAGE11_AGGREGATOR_REGISTRATION'
    );
  }

  return {
    kind: REPORT_KIND,
    change: 'cd-stage11-runtime-security-falco',
    generatedAt: nowDate.toISOString(),
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    checks,
    platform: {
      current: config?.platform?.current ?? null,
      supportsEBPF: config?.platform?.supportsEBPF ?? null,
      verdict: config?.verdict ?? null,
      rule: config?.platform?.naRule ?? null,
    },
    btfVerification: {
      status: config?.btfVerification?.status ?? null,
      result: config?.btfVerification?.result ?? null,
    },
    alertRouting: {
      channel: config?.alertRouting?.channel ?? null,
      target: config?.alertRouting?.target ?? null,
      runbook: config?.alertRouting?.runbook ?? null,
    },
    tuning: {
      status: config?.tuning?.status ?? null,
      maxAlertsPerHour: config?.tuning?.maxAlertsPerHour ?? null,
    },
    aggregatorRegistration: STAGE11_AGGREGATOR_REGISTRATION,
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
  if (subcommand === 'activation') {
    const flag = args['btf-available'];
    if (flag === undefined || flag === true) {
      console.error(
        'Usage: runtime-security-falco.mjs activation --btf-available <true|false>'
      );
      return 2;
    }
    const normalized = String(flag).trim().toLowerCase();
    if (normalized !== 'true' && normalized !== 'false') {
      console.error(`Invalid --btf-available value: ${flag}`);
      return 2;
    }
    const report = {
      ...evaluateActivation({ btfAvailable: normalized }),
      generatedAt: nowDate.toISOString(),
    };
    try {
      writeJson(args.out || DEFAULT_ACTIVATION_OUT_PATH, report);
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    console.log(`Falco activation ${report.verdict} (${report.reason})`);
    return 0;
  }
  if (subcommand === 'verify') {
    let config;
    try {
      config = readJson(configPath, 'config');
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    const report = verifyRuntimeSecurityFalco({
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
      `Falco runtime security setup ${report.verdict} (${report.errors.length} error(s))`
    );
    return report.verdict === 'PASS' ? 0 : 1;
  }
  console.error(
    'Usage: runtime-security-falco.mjs <verify|activation> [options]'
  );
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
