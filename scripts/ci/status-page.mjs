#!/usr/bin/env node

// ============================================================================
// status-page.mjs — Status page libre self-host (Stage 11,
// change `cd-stage11-status-page`).
// ADVISORY: comunicacion externa, sin merge gate ni miembro del agregador
// stage11-monitoring / stage11-complete.
// ============================================================================
// Subcomandos:
//   verify [--config config/status-page.json] [--now ISO] [--out path]
//     Valida decision de tool (Uptime Kuma, MIT), hosting self-host (ECS
//     Fargate + EFS + ALB), modulo Terraform + wiring staging, componentes
//     (api/web/database), notificaciones a suscriptores (email doble opt-in +
//     webhook), integracion con incident response (runbook + anuncio), atestacion
//     de ejemplo, docs, trazabilidad, pipeline mark y exclusion del agregador.
//   attestation --input <json> [--config ...] [--now ISO] [--out path]
//     Valida la atestacion de accesibilidad y entrega de notificaciones
//     (task 2.3): tool, URL, frescura <= 30 dias, HTTP/TLS, componentes
//     visibles, email de prueba entregado y anuncio de incidente notificado.
//   announce --incident <json> [--config ...] [--now ISO] [--out path]
//     Construye el anuncio de status page para un incidente (task 1.4):
//     severidad, estado, componentes, cadencia y sin PII.
//
// Exit: 0 PASS/OK; 1 FAIL; 2 uso/lectura/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';

export const REPORT_KIND = 'stage11-status-page';
export const ATTESTATION_KIND = 'stage11-status-page-attestation';
export const ATTESTATION_VALIDATION_KIND =
  'stage11-status-page-attestation-validation';
export const ANNOUNCEMENT_KIND = 'stage11-status-page-announcement';
export const DEFAULT_CONFIG_PATH = 'config/status-page.json';
export const DEFAULT_VERIFY_OUT_PATH =
  'stage11-reports/status-page-verify.json';
export const DEFAULT_ATTESTATION_OUT_PATH =
  'stage11-reports/status-page-attestation-validation.json';
export const DEFAULT_ANNOUNCEMENT_OUT_PATH =
  'stage11-reports/status-page-announcement.json';
export const PIPELINE_MARK = 'cd-stage11-status-page [ADVISORY] (exists)';
export const REQUIRED_COMPONENTS = ['api', 'web', 'database'];
export const REQUIRED_SEVERITIES = ['SEV1', 'SEV2', 'SEV3', 'SEV4'];
export const REQUIRED_STATUSES = [
  'investigating',
  'identified',
  'monitoring',
  'resolved',
];
export const REQUIRED_UPDATE_CADENCE = {
  SEV1: 30,
  SEV2: 60,
  SEV3: 120,
  SEV4: 480,
};
export const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
export const PERSONAL_DATA_KEYS = [
  'email',
  'phone',
  'phoneNumber',
  'address',
  'userName',
  'fullName',
  'userId',
];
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

function parseUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  try {
    return new URL(value.trim());
  } catch {
    return null;
  }
}

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function isObject(value) {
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

function hasPersonalDataKey(node, seen = new Set()) {
  if (!node || typeof node !== 'object') return false;
  if (seen.has(node)) return false;
  seen.add(node);
  if (Array.isArray(node)) {
    return node.some((entry) => hasPersonalDataKey(entry, seen));
  }
  for (const [key, value] of Object.entries(node)) {
    if (PERSONAL_DATA_KEYS.includes(key)) return true;
    if (hasPersonalDataKey(value, seen)) return true;
  }
  return false;
}

export function validateConfig(config) {
  const errors = [];
  if (!isObject(config)) return ['config must be an object'];
  if (config.change !== 'cd-stage11-status-page') {
    errors.push('change must be cd-stage11-status-page');
  }
  if (config.verdict !== 'ADVISORY') {
    errors.push('verdict must be ADVISORY');
  }
  if (!nonEmptyString(config.owner)) errors.push('owner is required');
  const tool = config.tool;
  if (!isObject(tool)) {
    errors.push('tool is required');
  } else {
    if (tool.selected !== 'uptime-kuma') {
      errors.push('tool.selected must be uptime-kuma');
    }
    if (tool.license !== 'MIT') errors.push('tool.license must be MIT');
    if (
      !nonEmptyString(tool.image) ||
      tool.image.includes(':latest') ||
      !tool.image.includes(':')
    ) {
      errors.push('tool.image must pin an explicit version (no :latest)');
    }
    if (tool.port !== 3001) errors.push('tool.port must be 3001');
    if (tool.healthPath !== '/') errors.push('tool.healthPath must be /');
    if (
      !Array.isArray(tool.notifiers) ||
      !tool.notifiers.includes('email') ||
      !tool.notifiers.includes('webhook')
    ) {
      errors.push('tool.notifiers must include email and webhook');
    }
    if (tool.adr !== 'ADR-001') errors.push('tool.adr must be ADR-001');
    if (!nonEmptyString(tool.decision)) {
      errors.push('tool.decision is required');
    }
    const alternatives = tool.alternatives;
    if (!isObject(alternatives)) {
      errors.push('tool.alternatives is required');
    } else {
      if (alternatives.openstatus?.license !== 'AGPL-3.0') {
        errors.push('tool.alternatives.openstatus.license must be AGPL-3.0');
      }
      if (alternatives.upptime?.license !== 'MIT') {
        errors.push('tool.alternatives.upptime.license must be MIT');
      }
      if (alternatives.kener?.license !== 'MIT') {
        errors.push('tool.alternatives.kener.license must be MIT');
      }
      if (alternatives.gatus?.license !== 'Apache-2.0') {
        errors.push('tool.alternatives.gatus.license must be Apache-2.0');
      }
    }
  }
  const hosting = config.hosting;
  if (!isObject(hosting)) {
    errors.push('hosting is required');
  } else {
    if (hosting.decision !== 'self-host-ecs-fargate-efs') {
      errors.push('hosting.decision must be self-host-ecs-fargate-efs');
    }
    if (hosting.adr !== 'ADR-002') errors.push('hosting.adr must be ADR-002');
    if (hosting.publicAccess !== true) {
      errors.push('hosting.publicAccess must be true');
    }
    if (hosting.module !== 'infrastructure/modules/status-page') {
      errors.push('hosting.module must be infrastructure/modules/status-page');
    }
    if (
      !Array.isArray(hosting.moduleFiles) ||
      hosting.moduleFiles.length !== 3
    ) {
      errors.push(
        'hosting.moduleFiles must list main.tf, variables.tf and outputs.tf'
      );
    }
    if (hosting.stagingMain !== 'infrastructure/envs/staging/main.tf') {
      errors.push(
        'hosting.stagingMain must be infrastructure/envs/staging/main.tf'
      );
    }
    if (hosting.stagingVars !== 'infrastructure/envs/staging/variables.tf') {
      errors.push(
        'hosting.stagingVars must be infrastructure/envs/staging/variables.tf'
      );
    }
    if (hosting.efsMountPath !== '/app/data') {
      errors.push('hosting.efsMountPath must be /app/data');
    }
  }
  const components = config.components;
  if (!Array.isArray(components) || components.length === 0) {
    errors.push('components must be a non-empty array');
  } else {
    for (const component of components) {
      if (
        !isObject(component) ||
        !nonEmptyString(component.id) ||
        !nonEmptyString(component.name) ||
        !['http', 'tcp'].includes(component.type) ||
        typeof component.critical !== 'boolean' ||
        typeof component.checkIntervalSeconds !== 'number' ||
        component.checkIntervalSeconds < 30
      ) {
        errors.push(
          'each component needs id, name, type http|tcp, critical, checkIntervalSeconds >= 30'
        );
        continue;
      }
      if (typeof component.retries !== 'number' || component.retries < 0) {
        errors.push(`component ${component.id} retries must be >= 0`);
      }
      if (component.type === 'http') {
        if (
          !nonEmptyString(component.monitor?.urlEnv) ||
          !nonEmptyString(component.monitor?.path)
        ) {
          errors.push(
            `http component ${component.id} needs monitor.urlEnv and monitor.path`
          );
        }
      } else if (
        !nonEmptyString(component.monitor?.hostEnv) ||
        !nonEmptyString(component.monitor?.portEnv)
      ) {
        errors.push(
          `tcp component ${component.id} needs monitor.hostEnv and monitor.portEnv`
        );
      }
    }
    for (const id of REQUIRED_COMPONENTS) {
      if (!components.some((component) => component.id === id)) {
        errors.push(`components must include ${id}`);
      }
    }
  }
  const notifications = config.notifications;
  if (!isObject(notifications)) {
    errors.push('notifications is required');
  } else {
    const subscribers = notifications.subscribers;
    if (
      !isObject(subscribers) ||
      subscribers.enabled !== true ||
      subscribers.doubleOptIn !== true ||
      !['email'].includes(subscribers.channel) ||
      !Array.isArray(subscribers.events) ||
      !subscribers.events.includes('incident-open') ||
      !subscribers.events.includes('incident-resolve')
    ) {
      errors.push(
        'notifications.subscribers must enable email with doubleOptIn and incident events'
      );
    }
    if (
      !Array.isArray(notifications.notifierChannels) ||
      !notifications.notifierChannels.includes('email') ||
      !notifications.notifierChannels.includes('webhook')
    ) {
      errors.push(
        'notifications.notifierChannels must include email and webhook'
      );
    }
    if (
      !isObject(notifications.email) ||
      notifications.email.enabled !== true
    ) {
      errors.push('notifications.email must be enabled');
    }
    if (
      !isObject(notifications.webhook) ||
      notifications.webhook.enabled !== true ||
      !nonEmptyString(notifications.webhook.urlEnv)
    ) {
      errors.push('notifications.webhook must be enabled with urlEnv');
    }
    if (notifications.noPII !== true) {
      errors.push('notifications.noPII must be true');
    }
  }
  const integration = config.incidentIntegration;
  if (!isObject(integration)) {
    errors.push('incidentIntegration is required');
  } else {
    if (integration.adr !== 'ADR-003') {
      errors.push('incidentIntegration.adr must be ADR-003');
    }
    if (!nonEmptyString(integration.mechanism)) {
      errors.push('incidentIntegration.mechanism is required');
    }
    if (integration.dependsOn !== 'cd-stage11-incident-response-alerting') {
      errors.push(
        'incidentIntegration.dependsOn must be cd-stage11-incident-response-alerting'
      );
    }
    if (integration.ownerRole !== 'communications') {
      errors.push('incidentIntegration.ownerRole must be communications');
    }
    if (
      !Array.isArray(integration.announcementStatuses) ||
      !REQUIRED_STATUSES.every((status) =>
        integration.announcementStatuses.includes(status)
      )
    ) {
      errors.push(
        'incidentIntegration.announcementStatuses must include investigating, identified, monitoring, resolved'
      );
    }
    if (!isObject(integration.updateCadenceMinutes)) {
      errors.push('incidentIntegration.updateCadenceMinutes is required');
    } else {
      for (const severity of REQUIRED_SEVERITIES) {
        if (
          integration.updateCadenceMinutes[severity] !==
          REQUIRED_UPDATE_CADENCE[severity]
        ) {
          errors.push(
            `incidentIntegration.updateCadenceMinutes.${severity} must be ${REQUIRED_UPDATE_CADENCE[severity]}`
          );
        }
      }
    }
    if (!isObject(integration.severityComponents)) {
      errors.push('incidentIntegration.severityComponents is required');
    } else {
      for (const severity of REQUIRED_SEVERITIES) {
        if (!Array.isArray(integration.severityComponents[severity])) {
          errors.push(
            `incidentIntegration.severityComponents.${severity} must be an array`
          );
        }
      }
    }
    if (
      !isObject(integration.webhook) ||
      !nonEmptyString(integration.webhook.urlEnv) ||
      !nonEmptyString(integration.webhook.tokenEnv)
    ) {
      errors.push(
        'incidentIntegration.webhook must define urlEnv and tokenEnv'
      );
    }
    if (integration.noPII !== true) {
      errors.push('incidentIntegration.noPII must be true');
    }
    if (!nonEmptyString(integration.runbook)) {
      errors.push('incidentIntegration.runbook is required');
    }
  }
  const attestation = config.attestation;
  if (
    !isObject(attestation) ||
    attestation.kind !== ATTESTATION_KIND ||
    !nonEmptyString(attestation.samplePath) ||
    attestation.maxAgeDays !== 30 ||
    !Array.isArray(attestation.requiredFields) ||
    attestation.requiredFields.length === 0
  ) {
    errors.push(
      `attestation must define kind ${ATTESTATION_KIND}, samplePath, maxAgeDays 30 and requiredFields`
    );
  }
  const docs = config.documentation;
  if (
    !isObject(docs) ||
    !nonEmptyString(docs.doc) ||
    !nonEmptyString(docs.traceability) ||
    !nonEmptyString(docs.design)
  ) {
    errors.push('documentation must define doc, traceability and design paths');
  }
  if (
    !isObject(config.verification) ||
    config.verification.script !== 'scripts/ci/status-page.mjs'
  ) {
    errors.push('verification.script must be scripts/ci/status-page.mjs');
  }
  const aggregator = config.aggregator;
  if (
    !isObject(aggregator) ||
    aggregator.included !== false ||
    !Array.isArray(aggregator.excludedFrom) ||
    !aggregator.excludedFrom.includes('stage11-monitoring') ||
    !aggregator.excludedFrom.includes('stage11-complete')
  ) {
    errors.push(
      'aggregator must be excluded from stage11-monitoring and stage11-complete'
    );
  }
  return errors;
}

export function validateAttestation({
  config,
  attestation,
  now = new Date(),
} = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  const errors = [];
  if (!nowDate) errors.push('now must be a valid date');
  if (!isObject(attestation)) {
    return {
      kind: ATTESTATION_VALIDATION_KIND,
      ok: false,
      verdict: 'FAIL',
      errors: ['attestation must be an object'],
    };
  }
  const maxAgeDays = config?.attestation?.maxAgeDays ?? 30;
  if (attestation.kind !== (config?.attestation?.kind ?? ATTESTATION_KIND)) {
    errors.push(
      `attestation.kind must be ${config?.attestation?.kind ?? ATTESTATION_KIND}`
    );
  }
  if (attestation.tool !== config?.tool?.selected) {
    errors.push('attestation.tool must match config.tool.selected');
  }
  const url = parseUrl(attestation.url);
  if (!url || !['http:', 'https:'].includes(url.protocol)) {
    errors.push('attestation.url must be a valid http(s) URL');
  }
  if (!nonEmptyString(attestation.verifiedBy)) {
    errors.push('attestation.verifiedBy is required');
  }
  const verifiedAt = parseDate(attestation.verifiedAt);
  if (!verifiedAt) {
    errors.push('attestation.verifiedAt must be a valid ISO date');
  } else if (nowDate) {
    if (verifiedAt.getTime() > nowDate.getTime()) {
      errors.push('attestation.verifiedAt is in the future');
    } else if (nowDate.getTime() - verifiedAt.getTime() > maxAgeDays * DAY_MS) {
      errors.push(`attestation is older than ${maxAgeDays} days`);
    }
  }
  const acc = attestation.accessibility;
  if (!isObject(acc)) {
    errors.push('attestation.accessibility is required');
  } else {
    if (acc.result !== 'PASS') {
      errors.push('accessibility.result must be PASS');
    }
    if (
      !Number.isInteger(acc.statusCode) ||
      acc.statusCode < 200 ||
      acc.statusCode >= 400
    ) {
      errors.push('accessibility.statusCode must be 2xx/3xx');
    }
    if (!parseDate(acc.checkedAt)) {
      errors.push('accessibility.checkedAt must be a valid ISO date');
    }
    if (typeof acc.tlsValid !== 'boolean') {
      errors.push('accessibility.tlsValid must be a boolean');
    } else if (url?.protocol === 'https:' && acc.tlsValid !== true) {
      errors.push('https URL requires accessibility.tlsValid true');
    }
  }
  const componentIds = (config?.components ?? []).map(
    (component) => component.id
  );
  if (!Array.isArray(attestation.components)) {
    errors.push('attestation.components must be an array');
  } else {
    for (const id of componentIds) {
      const entry = attestation.components.find(
        (component) => component?.id === id
      );
      if (!entry) {
        errors.push(`attestation missing component ${id}`);
        continue;
      }
      if (entry.visible !== true) {
        errors.push(`component ${id} must be visible`);
      }
      if (!nonEmptyString(entry.status)) {
        errors.push(`component ${id} status is required`);
      }
    }
  }
  const sub = attestation.subscriberNotifications;
  if (!isObject(sub)) {
    errors.push('attestation.subscriberNotifications is required');
  } else {
    if (sub.emailEnabled !== true) {
      errors.push('subscriberNotifications.emailEnabled must be true');
    }
    if (sub.doubleOptIn !== true) {
      errors.push('subscriberNotifications.doubleOptIn must be true');
    }
    if (!parseDate(sub.testSentAt)) {
      errors.push(
        'subscriberNotifications.testSentAt must be a valid ISO date'
      );
    }
    if (sub.testDelivered !== true) {
      errors.push('subscriberNotifications.testDelivered must be true');
    }
    if (
      typeof sub.testRecipientCount !== 'number' ||
      sub.testRecipientCount < 1
    ) {
      errors.push('subscriberNotifications.testRecipientCount must be >= 1');
    }
  }
  const ann = attestation.incidentAnnouncement;
  if (!isObject(ann)) {
    errors.push('attestation.incidentAnnouncement is required');
  } else {
    if (!nonEmptyString(ann.incidentId)) {
      errors.push('incidentAnnouncement.incidentId is required');
    }
    if (!parseDate(ann.testedAt)) {
      errors.push('incidentAnnouncement.testedAt must be a valid ISO date');
    }
    if (ann.announced !== true) {
      errors.push('incidentAnnouncement.announced must be true');
    }
    if (ann.subscribersNotified !== true) {
      errors.push('incidentAnnouncement.subscribersNotified must be true');
    }
    if (
      !config?.incidentIntegration?.announcementStatuses?.includes(ann.status)
    ) {
      errors.push('incidentAnnouncement.status is not an allowed status');
    }
  }
  return {
    kind: ATTESTATION_VALIDATION_KIND,
    generatedAt: nowDate ? nowDate.toISOString() : null,
    ok: errors.length === 0,
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    errors,
  };
}

export function buildIncidentAnnouncement({
  config,
  incident,
  now = new Date(),
} = {}) {
  const nowDate = now instanceof Date ? now : parseDate(now);
  const errors = [];
  if (!nowDate) errors.push('now must be a valid date');
  if (!isObject(incident)) {
    errors.push('incident must be an object');
  }
  const incidentId = incident?.incidentId;
  if (!nonEmptyString(incidentId)) errors.push('incidentId is required');
  const severity = incident?.severity;
  if (!REQUIRED_SEVERITIES.includes(severity)) {
    errors.push('severity must be SEV1..SEV4');
  }
  const status = incident?.status;
  const allowedStatuses =
    config?.incidentIntegration?.announcementStatuses ?? REQUIRED_STATUSES;
  if (!allowedStatuses.includes(status)) {
    errors.push(`status must be one of ${allowedStatuses.join(', ')}`);
  }
  if (!nonEmptyString(incident?.title)) errors.push('title is required');
  if (!nonEmptyString(incident?.message)) errors.push('message is required');
  if (config?.incidentIntegration?.noPII !== false) {
    const text = `${incident?.title ?? ''} ${incident?.message ?? ''}`;
    if (EMAIL_RE.test(text)) {
      errors.push('announcement must not contain PII (email found)');
    }
    if (hasPersonalDataKey(incident)) {
      errors.push('announcement must not contain personal data fields');
    }
  }
  const componentIds = Array.isArray(config?.components)
    ? config.components.map((component) => component.id)
    : [];
  let selectedComponents = incident?.componentIds;
  if (selectedComponents === undefined) {
    selectedComponents =
      config?.incidentIntegration?.severityComponents?.[severity] ?? [];
  }
  if (!Array.isArray(selectedComponents)) {
    errors.push('componentIds must be an array');
    selectedComponents = [];
  } else {
    for (const id of selectedComponents) {
      if (!componentIds.includes(id)) {
        errors.push(`unknown component id ${id}`);
      }
    }
  }
  const uniqueComponents = [...new Set(selectedComponents)];
  const cadence =
    config?.incidentIntegration?.updateCadenceMinutes?.[severity] ??
    REQUIRED_UPDATE_CADENCE[severity];
  const announcement = {
    kind: ANNOUNCEMENT_KIND,
    generatedAt: nowDate ? nowDate.toISOString() : null,
    incidentId: incidentId ?? null,
    severity: severity ?? null,
    status: status ?? null,
    title: incident?.title ?? null,
    message: incident?.message ?? null,
    componentIds: uniqueComponents,
    notifySubscribers: true,
    ownerRole: config?.incidentIntegration?.ownerRole ?? 'communications',
    updateCadenceMinutes: cadence ?? null,
    nextUpdateBefore:
      nowDate && typeof cadence === 'number'
        ? new Date(nowDate.getTime() + cadence * 60_000).toISOString()
        : null,
    source: 'incident-response',
    webhook: {
      urlEnv:
        config?.incidentIntegration?.webhook?.urlEnv ??
        'STATUS_PAGE_INCIDENT_WEBHOOK_URL',
      tokenEnv:
        config?.incidentIntegration?.webhook?.tokenEnv ??
        'STATUS_PAGE_INCIDENT_WEBHOOK_TOKEN',
      auth: config?.incidentIntegration?.webhook?.auth ?? 'bearer',
    },
    noPII: true,
  };
  return {
    kind: ANNOUNCEMENT_KIND,
    generatedAt: nowDate ? nowDate.toISOString() : null,
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    incidentId: incidentId ?? null,
    severity: severity ?? null,
    status: status ?? null,
    componentIds: uniqueComponents,
    delivery: { mode: 'dry-run', delivered: false },
    announcement: errors.length === 0 ? announcement : null,
    errors: [...new Set(errors)],
  };
}

function checkModule({ config, root, overrides, errors, checks }) {
  const moduleFiles = config?.hosting?.moduleFiles ?? [];
  const mainText = readText(root, moduleFiles[0] ?? '', overrides);
  const varsText = readText(root, moduleFiles[1] ?? '', overrides);
  const outputsText = readText(root, moduleFiles[2] ?? '', overrides);
  const failures = [];
  if (!mainText) failures.push(`missing module file ${moduleFiles[0]}`);
  else {
    const requiredMain = [
      '"FARGATE"',
      'aws_efs_file_system',
      'aws_efs_access_point',
      'aws_ecs_task_definition',
      'aws_ecs_service',
      'aws_lb"',
      'aws_lb_target_group',
      'aws_lb_listener',
      'aws_wafv2_web_acl_association',
      'aws_cloudwatch_log_group',
      'containerPath = "/app/data"',
      'internal           = false',
    ];
    for (const needle of requiredMain) {
      if (!mainText.includes(needle)) {
        failures.push(`status-page module main.tf must contain ${needle}`);
      }
    }
    for (const needle of [
      'aws_vpc_security_group_ingress_rule" "tasks_nfs_self"',
      'aws_vpc_security_group_egress_rule" "tasks_nfs_self"',
      'from_port                    = 2049',
    ]) {
      if (!mainText.includes(needle)) {
        failures.push(
          `status-page module main.tf must define NFS 2049 SG rule (${needle})`
        );
      }
    }
  }
  if (!varsText) failures.push(`missing module file ${moduleFiles[1]}`);
  else {
    if (!varsText.includes('louislam/uptime-kuma:1.23.16')) {
      failures.push(
        'status-page module variables.tf must pin Uptime Kuma image'
      );
    }
    for (const needle of [
      'certificate_arn',
      'waf_acl_arn',
      'ecs_cluster_name',
    ]) {
      if (!varsText.includes(`variable "${needle}"`)) {
        failures.push(`status-page module must define variable ${needle}`);
      }
    }
    const imageDefault = varsText.match(
      /variable\s+"image"[\s\S]*?default\s*=\s*"([^"]+)"/
    );
    if (imageDefault && /:latest\s*$/i.test(imageDefault[1])) {
      failures.push(
        'status-page module must forbid :latest image tag (default uses :latest)'
      );
    }
    if (!/endswith\(var\.image,\s*":latest"\)/.test(varsText)) {
      failures.push(
        'status-page module must include a :latest validation guard'
      );
    }
  }
  if (!outputsText) failures.push(`missing module file ${moduleFiles[2]}`);
  else {
    for (const needle of ['status_page_url', 'alb_dns_name', 'service_name']) {
      if (!outputsText.includes(`output "${needle}"`)) {
        failures.push(`status-page module must output ${needle}`);
      }
    }
  }
  checks.terraform = failures.length === 0;
  errors.push(...failures);

  const stagingMain = readText(
    root,
    config?.hosting?.stagingMain ?? '',
    overrides
  );
  const stagingVars = readText(
    root,
    config?.hosting?.stagingVars ?? '',
    overrides
  );
  const stagingFailures = [];
  if (
    !stagingMain ||
    !stagingMain.includes('module "status_page"') ||
    !stagingMain.includes('source = "../../modules/status-page"') ||
    !stagingMain.includes('public_subnet_ids') ||
    !stagingMain.includes('private_subnet_ids') ||
    !stagingMain.includes('module.waf.web_acl_arn') ||
    !stagingMain.includes('module.ecs.cluster_name')
  ) {
    stagingFailures.push(
      'staging main.tf must instantiate module "status_page" with VPC/subnets/ECS/WAF wiring'
    );
  }
  if (
    !stagingVars ||
    !stagingVars.includes('variable "status_page_image"') ||
    !stagingVars.includes('louislam/uptime-kuma:1.23.16') ||
    !stagingVars.includes('variable "status_page_certificate_arn"')
  ) {
    stagingFailures.push(
      'staging variables.tf must define status_page_image and status_page_certificate_arn'
    );
  }
  checks.stagingWiring = stagingFailures.length === 0;
  errors.push(...stagingFailures);
}

export function verifyStatusPage({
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
  const errors = [];
  const checks = {};
  const configErrors = validateConfig(config);
  checks.config = configErrors.length === 0;
  errors.push(...configErrors);

  const toolOk = Boolean(
    config?.tool?.selected === 'uptime-kuma' &&
    config?.tool?.license === 'MIT' &&
    config?.tool?.decision &&
    config?.tool?.alternatives?.openstatus?.license === 'AGPL-3.0' &&
    config?.tool?.alternatives?.upptime?.license === 'MIT'
  );
  checks.toolDecision = toolOk;
  if (!toolOk) {
    errors.push(
      'tool decision must select Uptime Kuma (MIT) and document alternatives'
    );
  }

  const hostingOk = Boolean(
    config?.hosting?.decision === 'self-host-ecs-fargate-efs' &&
    config?.hosting?.publicAccess === true &&
    config?.hosting?.efsMountPath === '/app/data'
  );
  checks.hosting = hostingOk;
  if (!hostingOk) {
    errors.push(
      'hosting must be self-host ECS Fargate + EFS with public access'
    );
  }

  checkModule({ config, root, overrides, errors, checks });

  const docText =
    readText(root, config?.documentation?.doc ?? '', overrides) ?? '';
  const componentIds = (config?.components ?? []).map((c) => c.id);
  const componentsOk = Boolean(
    REQUIRED_COMPONENTS.every((id) => componentIds.includes(id)) &&
    REQUIRED_COMPONENTS.every((id) =>
      new RegExp(`\\b${id}\\b`, 'i').test(docText)
    )
  );
  checks.components = componentsOk;
  if (!componentsOk) {
    errors.push(
      'components api, web and database must be configured and documented'
    );
  }

  const notificationsOk = Boolean(
    config?.notifications?.subscribers?.enabled === true &&
    config?.notifications?.subscribers?.doubleOptIn === true &&
    /subscriber|suscriptor/i.test(docText) &&
    /double.?opt.?in|doble opt-in/i.test(docText) &&
    /email/i.test(docText) &&
    /webhook/i.test(docText)
  );
  checks.notifications = notificationsOk;
  if (!notificationsOk) {
    errors.push(
      'subscriber notifications (email double opt-in + webhook) must be configured and documented'
    );
  }

  const runbookText =
    readText(root, config?.incidentIntegration?.runbook ?? '', overrides) ?? '';
  const runbookOk =
    runbookText.trim() !== '' &&
    /investigating/i.test(runbookText) &&
    /identified/i.test(runbookText) &&
    /monitoring/i.test(runbookText) &&
    /resolved/i.test(runbookText) &&
    ['SEV1', 'SEV2', 'SEV3', 'SEV4'].every((sev) =>
      runbookText.includes(sev)
    ) &&
    /comunicaciones|communications/i.test(runbookText) &&
    /sin PII|no PII/i.test(runbookText);
  const integrationOk = Boolean(
    config?.incidentIntegration?.adr === 'ADR-003' &&
    config?.incidentIntegration?.ownerRole === 'communications' &&
    REQUIRED_STATUSES.every((status) =>
      config?.incidentIntegration?.announcementStatuses?.includes(status)
    ) &&
    REQUIRED_SEVERITIES.every(
      (sev) =>
        config?.incidentIntegration?.updateCadenceMinutes?.[sev] ===
        REQUIRED_UPDATE_CADENCE[sev]
    ) &&
    runbookOk
  );
  checks.incidentIntegration = integrationOk;
  if (!integrationOk) {
    errors.push(
      'incident response integration must define severity components, update cadence and announcement runbook (no PII)'
    );
  }

  const sampleText =
    readText(root, config?.attestation?.samplePath ?? '', overrides) ?? '';
  let attestationOk = false;
  if (sampleText) {
    try {
      const sample = JSON.parse(sampleText);
      attestationOk = validateAttestation({
        config,
        attestation: sample,
        now: nowDate,
      }).ok;
    } catch {
      attestationOk = false;
    }
  }
  checks.attestation = attestationOk;
  if (!attestationOk) {
    errors.push(
      'sample attestation must pass accessibility, component, notification and incident announcement checks'
    );
  }

  const docOk = Boolean(
    docText &&
    /Uptime Kuma/i.test(docText) &&
    /MIT/.test(docText) &&
    /OpenStatus/i.test(docText) &&
    /AGPL/.test(docText) &&
    /Upptime/i.test(docText) &&
    /Kener/i.test(docText) &&
    /Gatus/i.test(docText) &&
    /self-host/i.test(docText) &&
    /ECS Fargate/i.test(docText) &&
    /EFS/.test(docText) &&
    /subscriber|suscriptor/i.test(docText) &&
    /double.?opt.?in|doble opt-in/i.test(docText) &&
    /incident response/i.test(docText) &&
    /announcement|anuncio/i.test(docText) &&
    /attestation|atestaci/i.test(docText) &&
    /accessib|accesib/i.test(docText) &&
    /notification delivery|entrega\s+de\s+notificaciones/i.test(docText) &&
    /ADVISORY/.test(docText) &&
    /excluded|excluido|separate/i.test(docText) &&
    /unverified|no se ejecut|pendiente/i.test(docText) &&
    docText.includes('config/status-page.json') &&
    docText.includes('infrastructure/modules/status-page')
  );
  checks.documentation = docOk;
  if (!docOk) {
    errors.push(
      'doc must document tool decision/alternatives, self-host ECS Fargate+EFS, components, subscriber notifications, incident integration and staging status'
    );
  }

  const traceText =
    readText(root, config?.documentation?.traceability ?? '', overrides) ?? '';
  checks.traceability = Boolean(
    traceText.includes('cd-stage11-status-page') &&
    traceText.includes('config/status-page.json')
  );
  if (!checks.traceability) {
    errors.push(
      'traceability must reference cd-stage11-status-page and config/status-page.json'
    );
  }

  const pipelineText =
    readText(root, 'docs/ci-cd/ci-cd-pipeline-empresarial.md', overrides) ?? '';
  checks.pipeline = pipelineText.includes(PIPELINE_MARK);
  if (!checks.pipeline) {
    errors.push(`pipeline doc must mark ${PIPELINE_MARK}`);
  }

  const deployText =
    readText(root, '.github/workflows/deploy.yml', overrides) ?? '';
  checks.notInDeploy = Boolean(
    deployText &&
    !/^ {2}cd-stage11-status-page:/m.test(deployText) &&
    !/^ {2}status-page:/m.test(deployText)
  );
  if (!checks.notInDeploy) {
    errors.push(
      'deploy.yml must not define cd-stage11-status-page (excluded external comms)'
    );
  }

  checks.aggregator = Boolean(
    config?.aggregator?.included === false &&
    config?.aggregator?.excludedFrom?.includes('stage11-monitoring') &&
    config?.aggregator?.excludedFrom?.includes('stage11-complete')
  );
  if (!checks.aggregator) {
    errors.push('status page must be excluded from stage11 aggregators');
  }

  const uniqueErrors = [...new Set(errors)];
  return {
    kind: REPORT_KIND,
    change: 'cd-stage11-status-page',
    generatedAt: nowDate.toISOString(),
    verdict: uniqueErrors.length === 0 ? 'PASS' : 'FAIL',
    checks,
    errors: uniqueErrors,
  };
}

function runVerify(args, nowDate) {
  let config;
  try {
    config = readJson(args.config || DEFAULT_CONFIG_PATH, 'config');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const report = verifyStatusPage({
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
    `Status page verify ${report.verdict} (${report.errors.length} error(s))`
  );
  return report.verdict === 'PASS' ? 0 : 1;
}

function runAttestation(args, nowDate) {
  if (!nonEmptyString(args.input)) {
    console.error(
      'Usage: status-page.mjs attestation --input <json> [--config path] [--now ISO] [--out path]'
    );
    return 2;
  }
  let config;
  let attestation;
  try {
    config = readJson(args.config || DEFAULT_CONFIG_PATH, 'config');
    attestation = readJson(args.input, 'attestation');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const report = validateAttestation({
    config,
    attestation,
    now: nowDate,
  });
  try {
    writeJson(args.out || DEFAULT_ATTESTATION_OUT_PATH, report);
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  console.log(
    `Status page attestation ${report.verdict} (${report.errors.length} error(s))`
  );
  return report.ok ? 0 : 1;
}

function runAnnounce(args, nowDate) {
  if (!nonEmptyString(args.incident)) {
    console.error(
      'Usage: status-page.mjs announce --incident <json> [--config path] [--now ISO] [--out path]'
    );
    return 2;
  }
  let config;
  let incident;
  try {
    config = readJson(args.config || DEFAULT_CONFIG_PATH, 'config');
    incident = readJson(args.incident, 'incident');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  const report = buildIncidentAnnouncement({
    config,
    incident,
    now: nowDate,
  });
  try {
    writeJson(args.out || DEFAULT_ANNOUNCEMENT_OUT_PATH, report);
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  console.log(
    `Status page announcement ${report.verdict} (${report.errors.length} error(s))`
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
  if (subcommand === 'attestation') return runAttestation(args, nowDate);
  if (subcommand === 'announce') return runAnnounce(args, nowDate);
  console.error(
    'Usage: status-page.mjs <verify|attestation|announce> [options]'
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
