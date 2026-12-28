#!/usr/bin/env node

// ============================================================================
// incident-response-alerting.mjs — Incident response + on-call alerting
// (Stage 11, change `cd-stage11-incident-response-alerting`, BLOCKING).
// ============================================================================
// Subcomandos:
//   verify [--config config/incident-response-alerting.json]
//          --attestation <json> [--sns-status <json>] [--now ISO] [--out]
//     Valida la decision de proveedor (JSM Free / fallback PagerDuty Free;
//     Grafana IRM excluido para SMS Colombia), schedule/escalation/routing,
//     severidades SEV1-SEV4, roles (IC/Comunicaciones/Operaciones), runbooks
//     por alerta, cableado SNS Terraform + job de deploy.yml, atestacion de
//     provisionamiento (freshness <= 30 d) y, si se recibe, el estado real de
//     SNS (topic existe + suscripcion confirmada). Fail-closed.
//
// Exit: 0 PASS; 1 FAIL; 2 uso/lectura/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';

export const REPORT_KIND = 'stage11-incident-response-alerting';
export const ATTESTATION_KIND = 'stage11-oncall-provisioning-attestation';
export const DEFAULT_CONFIG_PATH = 'config/incident-response-alerting.json';
export const DEFAULT_OUT_PATH =
  'stage11-reports/incident-response-alerting.json';
export const PROVIDERS = [
  'jira-service-management',
  'pagerduty',
  'grafana-irm',
];
export const MONITORING_ALERTS = ['burn-rate', 'falco', 'uptime', 'crash-loop'];
export const SEVERITY_LEVELS = ['SEV1', 'SEV2', 'SEV3', 'SEV4'];
export const ROLE_KEYS = ['incidentCommander', 'communications', 'operations'];
export const DEFAULT_MAX_ATTESTATION_AGE_DAYS = 30;
export const STAGE11_AGGREGATOR_REGISTRATION = {
  mode: 'stage11-monitoring',
  root: 'stage11-complete',
  job: 'cd-stage11-incident-response-alerting',
  conditionalSkip: {
    flag: 'AWS_ROLE_ARN',
    activeWhen: "vars.AWS_ROLE_ARN == ''",
    ledger: 'DISABLED_JOBS/topology map',
    owner: 'ci-stage11-aggregator-topology',
  },
};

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

function includesAll(list, expected) {
  return (
    Array.isArray(list) &&
    expected.every((item) => list.includes(item)) &&
    list.length === expected.length
  );
}

export function validateConfig(config) {
  const errors = [];
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return ['config must be an object'];
  }
  const provider = config.provider;
  if (!provider || typeof provider !== 'object') {
    return ['config.provider is required'];
  }
  if (!PROVIDERS.includes(provider.selected)) {
    errors.push(
      'provider.selected must be jira-service-management, pagerduty or grafana-irm'
    );
  }
  if (provider.selected !== 'jira-service-management') {
    errors.push('provider.selected must be jira-service-management (ADR-001)');
  }
  if (provider.plan !== 'Free') errors.push('provider.plan must be Free');
  if (provider.fallback !== 'pagerduty') {
    errors.push('provider.fallback must be pagerduty');
  }
  if (provider.fallbackPlan !== 'Free') {
    errors.push('provider.fallbackPlan must be Free');
  }
  if (provider.excluded !== 'grafana-irm') {
    errors.push('provider.excluded must be grafana-irm');
  }
  if (!nonEmptyString(provider.decision)) {
    errors.push('provider.decision must document the provider decision');
  }
  if (!nonEmptyString(provider.openQuestion)) {
    errors.push('provider.openQuestion must record the open decision');
  }
  const limits = provider.limits;
  if (!limits || typeof limits !== 'object') {
    errors.push('provider.limits is required');
  } else {
    const jsm = limits.jiraServiceManagementFree;
    if (!jsm || jsm.agents !== 3) {
      errors.push('provider.limits.jiraServiceManagementFree.agents must be 3');
    }
    if (!jsm || jsm.smsPerMonth !== 200) {
      errors.push(
        'provider.limits.jiraServiceManagementFree.smsPerMonth must be 200'
      );
    }
    const pd = limits.pagerdutyFree;
    if (!pd || pd.users !== 5) {
      errors.push('provider.limits.pagerdutyFree.users must be 5');
    }
    if (!pd || pd.smsAndPhonePerMonth !== 100) {
      errors.push(
        'provider.limits.pagerdutyFree.smsAndPhonePerMonth must be 100'
      );
    }
    if (!pd || pd.phoneCalls !== false) {
      errors.push('provider.limits.pagerdutyFree.phoneCalls must be false');
    }
    const grafana = limits.grafanaIrmFree;
    if (!grafana || grafana.users !== 3) {
      errors.push('provider.limits.grafanaIrmFree.users must be 3');
    }
    if (!grafana || grafana.smsColombia !== false) {
      errors.push(
        'provider.limits.grafanaIrmFree.smsColombia must be false (excluded)'
      );
    }
  }
  const sms = config.smsColombia;
  if (!sms || typeof sms !== 'object') {
    errors.push('config.smsColombia is required');
  } else {
    if (!nonEmptyString(sms.decision)) {
      errors.push('smsColombia.decision is required');
    } else if (!/Colombia/i.test(sms.decision)) {
      errors.push('smsColombia.decision must mention Colombia');
    }
    if (sms.primaryChannel !== 'sms') {
      errors.push('smsColombia.primaryChannel must be sms');
    }
    if (
      !Array.isArray(sms.fallbackChannels) ||
      !['email', 'push', 'slack'].every((c) => sms.fallbackChannels.includes(c))
    ) {
      errors.push(
        'smsColombia.fallbackChannels must include email, push and slack'
      );
    }
    if (sms.grafanaSmsColombiaAvailable !== false) {
      errors.push(
        'smsColombia.grafanaSmsColombiaAvailable must be false (excluded)'
      );
    }
  }
  const onCall = config.onCall;
  if (!onCall || typeof onCall !== 'object') {
    errors.push('config.onCall is required');
  } else {
    const schedule = onCall.schedule;
    if (!schedule || typeof schedule !== 'object') {
      errors.push('onCall.schedule is required');
    } else {
      for (const field of ['name', 'timezone', 'rotation', 'coverage']) {
        if (!nonEmptyString(schedule[field])) {
          errors.push(`onCall.schedule.${field} is required`);
        }
      }
      if (schedule.coverage !== '24x7') {
        errors.push('onCall.schedule.coverage must be 24x7');
      }
    }
    const escalation = onCall.escalationPolicy;
    if (
      !escalation ||
      !Array.isArray(escalation.levels) ||
      escalation.levels.length < 3
    ) {
      errors.push('onCall.escalationPolicy must define at least 3 levels');
    } else {
      for (const level of escalation.levels) {
        if (
          !Number.isInteger(level?.level) ||
          !nonEmptyString(level?.target) ||
          !Number.isFinite(level?.timeoutMinutes) ||
          level.timeoutMinutes <= 0 ||
          !Array.isArray(level?.channels) ||
          level.channels.length === 0
        ) {
          errors.push(
            'every escalation level needs level, target, positive timeoutMinutes and channels'
          );
        }
      }
    }
    const routing = onCall.routingRule;
    if (!routing || typeof routing !== 'object') {
      errors.push('onCall.routingRule is required');
    } else {
      for (const field of ['name', 'source', 'targetSchedule']) {
        if (!nonEmptyString(routing[field])) {
          errors.push(`onCall.routingRule.${field} is required`);
        }
      }
      if (routing.targetSchedule !== onCall.schedule?.name) {
        errors.push(
          'onCall.routingRule.targetSchedule must match onCall.schedule.name'
        );
      }
      if (routing.escalationPolicy !== escalation?.name) {
        errors.push(
          'onCall.routingRule.escalationPolicy must match onCall.escalationPolicy.name'
        );
      }
      const mapping = routing.severityMapping;
      if (!mapping || typeof mapping !== 'object') {
        errors.push('onCall.routingRule.severityMapping is required');
      } else {
        for (const key of ['CRITICAL', 'ERROR', 'WARNING', 'INFO']) {
          if (!SEVERITY_LEVELS.includes(mapping[key])) {
            errors.push(
              `onCall.routingRule.severityMapping.${key} must map to SEV1-SEV4`
            );
          }
        }
      }
    }
    const provisioning = onCall.provisioning;
    if (!provisioning || typeof provisioning !== 'object') {
      errors.push('onCall.provisioning is required');
    } else {
      if (provisioning.attestationKind !== ATTESTATION_KIND) {
        errors.push(
          `onCall.provisioning.attestationKind must be ${ATTESTATION_KIND}`
        );
      }
      if (
        !Number.isFinite(provisioning.maxAgeDays) ||
        provisioning.maxAgeDays <= 0
      ) {
        errors.push('onCall.provisioning.maxAgeDays must be > 0');
      }
      for (const field of [
        'provider',
        'plan',
        'active',
        'schedule',
        'escalationPolicy',
        'routingRule',
        'verifiedAt',
        'verifiedBy',
        'notificationTest',
      ]) {
        if (
          !Array.isArray(provisioning.requiredFields) ||
          !provisioning.requiredFields.includes(field)
        ) {
          errors.push(
            `onCall.provisioning.requiredFields must include ${field}`
          );
        }
      }
    }
  }
  const sns = config.sns;
  if (!sns || typeof sns !== 'object') {
    errors.push('config.sns is required');
  } else {
    if (!String(sns.topicNamePattern || '').includes('{environment}')) {
      errors.push('sns.topicNamePattern must include {environment}');
    }
    const routingSource = String(config?.onCall?.routingRule?.source || '');
    if (
      routingSource &&
      String(sns.topicNamePattern || '') &&
      routingSource !== `sns:${sns.topicNamePattern}`
    ) {
      errors.push('onCall.routingRule.source must match sns.topicNamePattern');
    }
    if (!nonEmptyString(sns.region)) errors.push('sns.region is required');
    if (sns.protocol !== 'email' && sns.protocol !== 'https') {
      errors.push('sns.protocol must be email or https');
    }
    if (!nonEmptyString(sns.endpointEnv)) {
      errors.push('sns.endpointEnv is required');
    }
    if (!String(sns.alarmsSource || '').includes('cloudwatch-alarms')) {
      errors.push(
        'sns.alarmsSource must reference ci-stage11-cloudwatch-alarms'
      );
    }
    if (!String(sns.alarmActions || '').includes('topic_arn')) {
      errors.push('sns.alarmActions must reference the module topic_arn');
    }
    if (sns.cloudwatchPrincipal !== 'cloudwatch.amazonaws.com') {
      errors.push('sns.cloudwatchPrincipal must be cloudwatch.amazonaws.com');
    }
    if (sns.singleNotificationTarget !== true) {
      errors.push('sns.singleNotificationTarget must be true (ADR-002)');
    }
  }
  const severities = config.severities;
  if (!severities || typeof severities !== 'object') {
    errors.push('config.severities is required');
  } else {
    const keys = Object.keys(severities);
    if (!includesAll(keys, SEVERITY_LEVELS)) {
      errors.push(
        'config.severities must define exactly SEV1, SEV2, SEV3 and SEV4'
      );
    }
    for (const level of SEVERITY_LEVELS) {
      const entry = severities[level];
      if (!entry || typeof entry !== 'object') {
        errors.push(`severities.${level} is required`);
        continue;
      }
      if (!nonEmptyString(entry.impact)) {
        errors.push(`severities.${level}.impact is required`);
      }
      for (const criterion of ['users', 'data', 'slo']) {
        if (!nonEmptyString(entry.criteria?.[criterion])) {
          errors.push(`severities.${level}.criteria.${criterion} is required`);
        }
      }
      if (
        !Number.isFinite(entry.responseTargetMinutes) ||
        entry.responseTargetMinutes <= 0
      ) {
        errors.push(`severities.${level}.responseTargetMinutes must be > 0`);
      }
      if (typeof entry.postmortemRequired !== 'boolean') {
        errors.push(`severities.${level}.postmortemRequired must be boolean`);
      }
    }
  }
  const roles = config.roles;
  if (!roles || typeof roles !== 'object') {
    errors.push('config.roles is required');
  } else {
    for (const key of ROLE_KEYS) {
      if (
        !nonEmptyString(roles[key]?.name) ||
        !nonEmptyString(roles[key]?.responsibilities)
      ) {
        errors.push(`roles.${key} must define name and responsibilities`);
      }
    }
  }
  const runbooks = config.runbooks;
  if (!Array.isArray(runbooks)) {
    errors.push('config.runbooks must be an array');
  } else {
    const alerts = runbooks.map((entry) => entry?.alert);
    if (!includesAll(alerts, MONITORING_ALERTS)) {
      errors.push(
        `config.runbooks must list exactly ${MONITORING_ALERTS.join(', ')}`
      );
    }
    for (const entry of runbooks) {
      if (!entry || typeof entry !== 'object') {
        errors.push('runbook entry must be an object');
        continue;
      }
      if (!nonEmptyString(entry.file) || !entry.file.endsWith('.md')) {
        errors.push(`runbook ${entry.alert ?? '?'} file must be a .md path`);
      }
      if (!nonEmptyString(entry.trigger)) {
        errors.push(`runbook ${entry.alert ?? '?'} trigger is required`);
      }
      if (!SEVERITY_LEVELS.includes(entry.severityDefault)) {
        errors.push(
          `runbook ${entry.alert ?? '?'} severityDefault must be SEV1-SEV4`
        );
      }
    }
  }
  const verification = config.verification;
  if (!verification || typeof verification !== 'object') {
    errors.push('config.verification is required (task 1.8)');
  } else {
    if (
      !/attestation/i.test(String(verification.mechanism)) ||
      !/sns|health/i.test(String(verification.mechanism))
    ) {
      errors.push(
        'verification.mechanism must combine attestation and SNS health check'
      );
    }
    if (!nonEmptyString(verification.workflow)) {
      errors.push('verification.workflow is required');
    }
    if (!nonEmptyString(verification.job)) {
      errors.push('verification.job is required');
    }
    if (!nonEmptyString(verification.artifact)) {
      errors.push('verification.artifact is required');
    }
    if (verification.requiresAttestation !== true) {
      errors.push('verification.requiresAttestation must be true');
    }
    if (verification.snsCheck !== true) {
      errors.push('verification.snsCheck must be true');
    }
  }
  const registration = config.aggregatorRegistration;
  if (!registration || typeof registration !== 'object') {
    errors.push('aggregatorRegistration is required');
  } else {
    if (
      registration.mode !== STAGE11_AGGREGATOR_REGISTRATION.mode ||
      registration.root !== STAGE11_AGGREGATOR_REGISTRATION.root ||
      registration.job !== STAGE11_AGGREGATOR_REGISTRATION.job ||
      registration.conditionalSkip?.flag !==
        STAGE11_AGGREGATOR_REGISTRATION.conditionalSkip.flag ||
      registration.conditionalSkip?.activeWhen !==
        STAGE11_AGGREGATOR_REGISTRATION.conditionalSkip.activeWhen
    ) {
      errors.push(
        'aggregatorRegistration must match STAGE11_AGGREGATOR_REGISTRATION'
      );
    }
  }
  return errors;
}

export function validateAttestation(
  attestation,
  { config, now = new Date(), maxAgeDays } = {}
) {
  const errors = [];
  if (
    !attestation ||
    typeof attestation !== 'object' ||
    Array.isArray(attestation)
  ) {
    return { ok: false, errors: ['attestation must be an object'] };
  }
  const nowDate = now instanceof Date ? now : parseDate(now);
  if (!nowDate) {
    return { ok: false, errors: ['now must be a valid date'] };
  }
  const limitDays =
    Number.isFinite(maxAgeDays) && maxAgeDays > 0
      ? maxAgeDays
      : (config?.onCall?.provisioning?.maxAgeDays ??
        DEFAULT_MAX_ATTESTATION_AGE_DAYS);
  if (attestation.kind !== ATTESTATION_KIND) {
    errors.push(`attestation.kind must be ${ATTESTATION_KIND}`);
  }
  const expectedProvider =
    config?.provider?.selected ?? 'jira-service-management';
  if (attestation.provider !== expectedProvider) {
    errors.push(
      `attestation.provider must match config.provider.selected (${expectedProvider})`
    );
  }
  if (attestation.plan !== (config?.provider?.plan ?? 'Free')) {
    errors.push('attestation.plan must match config.provider.plan');
  }
  if (attestation.active !== true) {
    errors.push('attestation.active must be true');
  }
  if (!nonEmptyString(attestation.schedule?.id)) {
    errors.push('attestation.schedule.id is required');
  }
  if (attestation.schedule?.name !== config?.onCall?.schedule?.name) {
    errors.push('attestation.schedule.name must match config.onCall.schedule');
  }
  if (attestation.schedule?.timezone !== config?.onCall?.schedule?.timezone) {
    errors.push(
      'attestation.schedule.timezone must match config.onCall.schedule'
    );
  }
  if (!nonEmptyString(attestation.escalationPolicy?.id)) {
    errors.push('attestation.escalationPolicy.id is required');
  }
  if (
    attestation.escalationPolicy?.name !==
    config?.onCall?.escalationPolicy?.name
  ) {
    errors.push(
      'attestation.escalationPolicy.name must match config.onCall.escalationPolicy'
    );
  }
  if (attestation.routingRule?.name !== config?.onCall?.routingRule?.name) {
    errors.push(
      'attestation.routingRule.name must match config.onCall.routingRule'
    );
  }
  if (!nonEmptyString(attestation.routingRule?.id)) {
    errors.push('attestation.routingRule.id is required');
  }
  const verifiedAt = parseDate(attestation.verifiedAt);
  if (!verifiedAt) {
    errors.push('attestation.verifiedAt must be a valid date');
  } else {
    const ageDays = (nowDate.getTime() - verifiedAt.getTime()) / 86_400_000;
    if (verifiedAt.getTime() > nowDate.getTime()) {
      errors.push('attestation.verifiedAt cannot be in the future');
    } else if (ageDays > limitDays) {
      errors.push(
        `attestation.verifiedAt is older than ${limitDays} days (stale)`
      );
    }
  }
  if (!nonEmptyString(attestation.verifiedBy)) {
    errors.push('attestation.verifiedBy is required');
  }
  const test = attestation.notificationTest;
  if (!test || typeof test !== 'object') {
    errors.push('attestation.notificationTest is required');
  } else {
    if (test.passed !== true) {
      errors.push('attestation.notificationTest.passed must be true');
    }
    const testedAt = parseDate(test.testedAt);
    if (!testedAt) {
      errors.push('attestation.notificationTest.testedAt must be a valid date');
    } else if (testedAt.getTime() > nowDate.getTime()) {
      errors.push(
        'attestation.notificationTest.testedAt cannot be in the future'
      );
    }
  }
  return { ok: errors.length === 0, errors };
}

export function validateSnsStatus(status, { config } = {}) {
  const errors = [];
  if (!status || typeof status !== 'object' || Array.isArray(status)) {
    return { ok: false, errors: ['sns status must be an object'] };
  }
  if (!nonEmptyString(status.topicArn)) {
    errors.push('sns status topicArn is required');
  }
  if (status.exists !== true) {
    errors.push('sns topic does not exist');
  }
  const subscriptions = Array.isArray(status.subscriptions)
    ? status.subscriptions
    : [];
  if (subscriptions.length === 0) {
    errors.push('sns topic has no subscriptions');
  }
  const expectedProtocol = config?.sns?.protocol ?? 'email';
  const confirmed = subscriptions.filter(
    (sub) =>
      sub?.protocol === expectedProtocol &&
      nonEmptyString(sub?.subscriptionArn) &&
      !/pending/i.test(String(sub.subscriptionArn)) &&
      !/deleted/i.test(String(sub.subscriptionArn))
  );
  if (subscriptions.length > 0 && confirmed.length === 0) {
    errors.push(
      `sns topic has no confirmed ${expectedProtocol} subscription (on-call endpoint not confirmed)`
    );
  }
  return { ok: errors.length === 0, errors };
}

function readText(root, relativePath) {
  try {
    return fs.readFileSync(path.resolve(root, relativePath), 'utf8');
  } catch {
    return null;
  }
}

function validateTerraform({ mainText, varsText, stagingMain, stagingVars }) {
  const errors = [];
  if (
    typeof mainText !== 'string' ||
    !/resource\s+"aws_sns_topic"\s+"alerts"\s*\{/.test(mainText)
  ) {
    errors.push('SNS topic resource is missing');
  }
  if (
    typeof mainText !== 'string' ||
    !/resource\s+"aws_sns_topic_subscription"\s+"oncall"\s*\{/.test(mainText)
  ) {
    errors.push('SNS on-call subscription resource is missing');
  }
  if (
    typeof mainText !== 'string' ||
    !/Service\s*=\s*"cloudwatch\.amazonaws\.com"/.test(mainText) ||
    !/aws:SourceAccount/.test(mainText)
  ) {
    errors.push('SNS topic policy must restrict publish to CloudWatch');
  }
  if (
    typeof varsText !== 'string' ||
    !/variable\s+"oncall_endpoint"\s*\{/.test(varsText)
  ) {
    errors.push('module variable oncall_endpoint is missing');
  }
  if (
    typeof stagingMain !== 'string' ||
    !/module\s+"incident_response_alerting"\s*\{/.test(stagingMain) ||
    !/modules\/incident-response-alerting/.test(stagingMain)
  ) {
    errors.push('staging must wire the incident-response-alerting module');
  }
  if (
    typeof stagingVars !== 'string' ||
    !/variable\s+"incident_response_oncall_endpoint"\s*\{/.test(stagingVars)
  ) {
    errors.push(
      'staging variable incident_response_oncall_endpoint is missing'
    );
  }
  return errors;
}

function validateRunbookText(alert, text) {
  const errors = [];
  if (typeof text !== 'string' || text.trim() === '') {
    return [`runbook for ${alert} is missing`];
  }
  if (!text.toLowerCase().includes(alert.toLowerCase())) {
    errors.push(`runbook for ${alert} must name the alert`);
  }
  if (!/situaci[oó]n|situation/i.test(text)) {
    errors.push(`runbook for ${alert} must describe the situation`);
  }
  if (!/primer paso|first step/i.test(text)) {
    errors.push(`runbook for ${alert} must give a first step`);
  }
  if (!/escalad|escalat/i.test(text)) {
    errors.push(`runbook for ${alert} must include escalation steps`);
  }
  if (!/SEV[1-4]/.test(text)) {
    errors.push(`runbook for ${alert} must reference a severity level`);
  }
  return errors;
}

export function verifyProvisioning({
  config,
  attestation,
  snsStatus = null,
  allowMissingSnsStatus = false,
  root = process.cwd(),
  now = new Date(),
} = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  const configErrors = validateConfig(config);
  const errors = [...configErrors];
  if (!nowDate) errors.push('now must be a valid date');
  const attestationResult = validateAttestation(attestation, {
    config,
    now: nowDate ?? new Date(),
  });
  errors.push(...attestationResult.errors);
  if (snsStatus === null && !allowMissingSnsStatus) {
    errors.push(
      'SNS status is required for verification (pass --sns-status or --allow-missing-sns-status for local dev)'
    );
  }
  const snsResult =
    snsStatus !== null
      ? validateSnsStatus(snsStatus, { config })
      : { ok: true, errors: [] };
  errors.push(...snsResult.errors);

  const moduleMain = readText(
    root,
    'infrastructure/modules/incident-response-alerting/main.tf'
  );
  const moduleVars = readText(
    root,
    'infrastructure/modules/incident-response-alerting/variables.tf'
  );
  const stagingMain = readText(root, 'infrastructure/envs/staging/main.tf');
  const stagingVars = readText(
    root,
    'infrastructure/envs/staging/variables.tf'
  );
  const deployText = readText(root, config?.verification?.workflow || '');
  const workflowJob = config?.verification?.job || '';
  const terraformErrors = validateTerraform({
    mainText: moduleMain,
    varsText: moduleVars,
    stagingMain,
    stagingVars,
  });
  errors.push(...terraformErrors);

  const runbooks = Array.isArray(config?.runbooks) ? config.runbooks : [];
  const runbookErrors = [];
  for (const entry of runbooks) {
    const text = entry?.file ? readText(root, entry.file) : null;
    runbookErrors.push(...validateRunbookText(entry?.alert, text));
  }
  errors.push(...runbookErrors);

  const workflowErrors = [];
  if (typeof deployText !== 'string' || deployText.trim() === '') {
    workflowErrors.push('deploy workflow is missing');
  } else {
    if (
      workflowJob === '' ||
      !new RegExp(`^  ${workflowJob}:\\s*$`, 'm').test(deployText)
    ) {
      workflowErrors.push(`deploy job ${workflowJob} is missing`);
    }
    if (!deployText.includes('incident-response-alerting.mjs verify')) {
      workflowErrors.push(
        'deploy job must run incident-response-alerting.mjs verify'
      );
    }
    if (!deployText.includes('ONCALL_ATTESTATION_JSON')) {
      workflowErrors.push('deploy job must require ONCALL_ATTESTATION_JSON');
    }
    const expectedArtifact = String(
      config?.verification?.artifact || '\u0000'
    ).replace('<run_id>', '${{ github.run_id }}');
    if (!deployText.includes(expectedArtifact)) {
      workflowErrors.push('deploy job must upload the evidence artifact');
    }
  }
  errors.push(...workflowErrors);

  const checks = {
    config: configErrors.length === 0,
    providerDecision:
      config?.provider?.selected === 'jira-service-management' &&
      config?.provider?.plan === 'Free' &&
      config?.provider?.fallback === 'pagerduty' &&
      config?.provider?.excluded === 'grafana-irm',
    smsDecision:
      config?.smsColombia?.primaryChannel === 'sms' &&
      config?.smsColombia?.grafanaSmsColombiaAvailable === false &&
      /Colombia/i.test(String(config?.smsColombia?.decision || '')),
    onCallProvisioning:
      Boolean(config?.onCall?.schedule?.name) &&
      Array.isArray(config?.onCall?.escalationPolicy?.levels) &&
      config.onCall.escalationPolicy.levels.length >= 3 &&
      Boolean(config?.onCall?.routingRule?.name) &&
      attestationResult.ok,
    snsWiring:
      terraformErrors.length === 0 &&
      /cloudwatch-alarms/.test(String(config?.sns?.alarmsSource || '')) &&
      config?.sns?.singleNotificationTarget === true,
    severities:
      includesAll(Object.keys(config?.severities || {}), SEVERITY_LEVELS) &&
      SEVERITY_LEVELS.every(
        (level) =>
          nonEmptyString(config?.severities?.[level]?.impact) &&
          nonEmptyString(config?.severities?.[level]?.criteria?.users) &&
          nonEmptyString(config?.severities?.[level]?.criteria?.data) &&
          nonEmptyString(config?.severities?.[level]?.criteria?.slo)
      ),
    roles: ROLE_KEYS.every(
      (key) =>
        nonEmptyString(config?.roles?.[key]?.name) &&
        nonEmptyString(config?.roles?.[key]?.responsibilities)
    ),
    runbooks: runbookErrors.length === 0 && runbooks.length === 4,
    ciVerification:
      workflowErrors.length === 0 &&
      config?.verification?.requiresAttestation === true &&
      config?.verification?.snsCheck === true &&
      attestationResult.ok,
    snsLive: snsStatus !== null ? snsResult.ok : allowMissingSnsStatus,
    aggregatorContract:
      config?.aggregatorRegistration?.mode ===
        STAGE11_AGGREGATOR_REGISTRATION.mode &&
      config?.aggregatorRegistration?.root ===
        STAGE11_AGGREGATOR_REGISTRATION.root &&
      config?.aggregatorRegistration?.job ===
        STAGE11_AGGREGATOR_REGISTRATION.job,
  };
  for (const [name, ok] of Object.entries(checks)) {
    if (!ok) errors.push(`check failed: ${name}`);
  }
  return {
    kind: REPORT_KIND,
    generatedAt: nowDate ? nowDate.toISOString() : null,
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    checks,
    errors: [...new Set(errors)],
    provider: config?.provider?.selected ?? null,
    snsLiveChecked: snsStatus !== null,
    artifact: config?.verification?.artifact ?? null,
    aggregatorRegistration: STAGE11_AGGREGATOR_REGISTRATION,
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
  if (subcommand !== 'verify') {
    console.error(
      'Usage: incident-response-alerting.mjs verify --attestation <json> [--sns-status <json>] [--allow-missing-sns-status] [--config ...] [--now ISO] [--out ...]'
    );
    return 2;
  }
  if (!args.attestation || args.attestation === true) {
    console.error(
      'Usage: incident-response-alerting.mjs verify --attestation <json> [--sns-status <json>] [--allow-missing-sns-status]'
    );
    return 2;
  }
  const configPath = args.config || DEFAULT_CONFIG_PATH;
  const nowDate = args.now ? parseDate(args.now) : new Date();
  if (args.now && !nowDate) {
    console.error(`Invalid --now value: ${args.now}`);
    return 2;
  }
  let config;
  let attestation;
  let snsStatus = null;
  try {
    config = readJson(configPath, 'config');
    attestation = readJson(args.attestation, 'attestation');
    if (args['sns-status'] && args['sns-status'] !== true) {
      snsStatus = readJson(args['sns-status'], 'sns status');
    }
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const report = verifyProvisioning({
    config,
    attestation,
    snsStatus,
    allowMissingSnsStatus: args['allow-missing-sns-status'] === true,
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
    `Incident response alerting verification ${report.verdict} (${report.errors.length} error(s))`
  );
  return report.verdict === 'PASS' ? 0 : 1;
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
