#!/usr/bin/env node

// ============================================================================
// rum-core-web-vitals.mjs — RUM Core Web Vitals del cliente web (Stage 11,
// change `cd-stage11-rum-core-web-vitals`).
// BLOCKING con skip condicional: sin FRONTEND_ENABLED=true el job se salta.
// ============================================================================
// Subcomandos:
//   verify [--config config/rum-core-web-vitals.json] [--now ISO] [--out]
//     Valida la configuracion (Faro default / own endpoint fallback, cota free
//     50k sesiones sin verificar, 5 metricas, privacidad sin PII ni cookies,
//     consentimiento para user meta, activacion condicional) y el cableado real
//     (cliente web-vitals, main.jsx, .env.example, docs, deploy.yml, pipeline).
//   activation --frontend-enabled <true|false> [--out]
//     Evalua el skip path: FRONTEND_ENABLED != true => SKIPPED (no fallo).
//
// Exit: 0 PASS/SKIPPED/OK; 1 FAIL; 2 uso/lectura/escritura.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';

export const REPORT_KIND = 'stage11-rum-core-web-vitals';
export const ACTIVATION_KIND = 'stage11-rum-core-web-vitals-activation';
export const DEFAULT_CONFIG_PATH = 'config/rum-core-web-vitals.json';
export const DEFAULT_OUT_PATH =
  'stage11-reports/rum-core-web-vitals-verify.json';
export const DEFAULT_ACTIVATION_OUT_PATH =
  'stage11-reports/rum-core-web-vitals-activation.json';
export const REQUIRED_METRICS = ['LCP', 'INP', 'CLS', 'FCP', 'TTFB'];
export const REQUIRED_WEB_VITALS_EXPORTS = [
  'onLCP',
  'onINP',
  'onCLS',
  'onFCP',
  'onTTFB',
];
export const REQUIRED_USER_META_KEYS = ['role', 'plan', 'segment'];
export const FREE_TIER_SESSIONS = 50000;
export const QUOTA_STATUS = 'unverified-pending-confirmation';
export const STAGE11_AGGREGATOR_REGISTRATION = {
  mode: 'stage11-monitoring',
  root: 'stage11-complete',
  job: 'cd-stage11-rum-core-web-vitals',
  conditionalSkip: {
    flag: 'FRONTEND_ENABLED',
    skipWhen: "FRONTEND_ENABLED != 'true'",
  },
  owner: 'ci-stage11-aggregator-topology',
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

function sameStringArray(left, right) {
  if (!Array.isArray(left) || left.length !== right.length) return false;
  if (!Array.isArray(right)) return false;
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

export function validateConfig(config) {
  const errors = [];
  if (!isPlainObject(config)) {
    return ['config must be an object'];
  }
  if (config.change !== 'cd-stage11-rum-core-web-vitals') {
    errors.push('change must be cd-stage11-rum-core-web-vitals');
  }
  if (config.verdict !== 'BLOCKING') {
    errors.push('verdict must be BLOCKING');
  }
  const skip = config.conditionalSkip;
  if (!isPlainObject(skip)) {
    errors.push('conditionalSkip is required');
  } else {
    if (skip.flag !== 'FRONTEND_ENABLED') {
      errors.push('conditionalSkip.flag must be FRONTEND_ENABLED');
    }
    if (skip.skipWhen !== "FRONTEND_ENABLED != 'true'") {
      errors.push(
        "conditionalSkip.skipWhen must be FRONTEND_ENABLED != 'true'"
      );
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
  const provider = config.provider;
  if (!isPlainObject(provider)) {
    errors.push('provider is required');
  } else {
    if (provider.selected !== 'grafana-faro') {
      errors.push('provider.selected must be grafana-faro (ADR-001)');
    }
    if (provider.fallback !== 'own-endpoint') {
      errors.push('provider.fallback must be own-endpoint');
    }
    if (provider.collectorPath !== '/collect') {
      errors.push('provider.collectorPath must be /collect');
    }
    if (provider.adr !== 'ADR-001') {
      errors.push('provider.adr must be ADR-001');
    }
  }
  const freeTier = config.freeTier;
  if (!isPlainObject(freeTier)) {
    errors.push('freeTier is required');
  } else {
    if (freeTier.sessionsPerMonth !== FREE_TIER_SESSIONS) {
      errors.push(`freeTier.sessionsPerMonth must be ${FREE_TIER_SESSIONS}`);
    }
    if (freeTier.quotaStatus !== QUOTA_STATUS) {
      errors.push(
        `freeTier.quotaStatus must be ${QUOTA_STATUS} (quota is unverified)`
      );
    }
    if (freeTier.monitoringRequired !== true) {
      errors.push('freeTier.monitoringRequired must be true');
    }
    if (!nonEmptyString(freeTier.note)) {
      errors.push('freeTier.note is required');
    }
  }
  if (!sameStringArray(config.metrics, REQUIRED_METRICS)) {
    errors.push(`metrics must be ${REQUIRED_METRICS.join(', ')}`);
  }
  const webVitals = config.webVitals;
  if (!isPlainObject(webVitals)) {
    errors.push('webVitals is required');
  } else {
    if (webVitals.package !== 'web-vitals') {
      errors.push('webVitals.package must be web-vitals');
    }
    if (!nonEmptyString(webVitals.module)) {
      errors.push('webVitals.module is required');
    }
    if (!nonEmptyString(webVitals.unitTest)) {
      errors.push('webVitals.unitTest is required');
    }
    if (
      !Array.isArray(webVitals.wiredIn) ||
      webVitals.wiredIn.length === 0 ||
      !webVitals.wiredIn.every(nonEmptyString)
    ) {
      errors.push('webVitals.wiredIn is required');
    }
    if (!sameStringArray(webVitals.exports, REQUIRED_WEB_VITALS_EXPORTS)) {
      errors.push(
        `webVitals.exports must be ${REQUIRED_WEB_VITALS_EXPORTS.join(', ')}`
      );
    }
  }
  const endpoint = config.endpoint;
  if (!isPlainObject(endpoint)) {
    errors.push('endpoint is required');
  } else {
    if (endpoint.faroEnv !== 'VITE_FARO_ENDPOINT') {
      errors.push('endpoint.faroEnv must be VITE_FARO_ENDPOINT');
    }
    if (endpoint.ownEndpointEnv !== 'VITE_RUM_ENDPOINT') {
      errors.push('endpoint.ownEndpointEnv must be VITE_RUM_ENDPOINT');
    }
    if (endpoint.frontendEnabledEnv !== 'VITE_FRONTEND_ENABLED') {
      errors.push('endpoint.frontendEnabledEnv must be VITE_FRONTEND_ENABLED');
    }
    if (endpoint.failClosed !== true) {
      errors.push('endpoint.failClosed must be true');
    }
    if (endpoint.noCookies !== true) {
      errors.push('endpoint.noCookies must be true');
    }
  }
  const privacy = config.privacy;
  if (!isPlainObject(privacy)) {
    errors.push('privacy is required');
  } else {
    if (privacy.noPII !== true) {
      errors.push('privacy.noPII must be true');
    }
    if (privacy.noCookies !== true) {
      errors.push('privacy.noCookies must be true');
    }
    if (privacy.consentRequiredForUserMeta !== true) {
      errors.push('privacy.consentRequiredForUserMeta must be true');
    }
    if (privacy.userMetaEnabled !== false) {
      errors.push('privacy.userMetaEnabled must be false by default');
    }
    if (privacy.consentEnv !== 'VITE_RUM_CONSENT') {
      errors.push('privacy.consentEnv must be VITE_RUM_CONSENT');
    }
    if (
      !sameStringArray(privacy.allowedUserMetaKeys, REQUIRED_USER_META_KEYS)
    ) {
      errors.push(
        `privacy.allowedUserMetaKeys must be ${REQUIRED_USER_META_KEYS.join(', ')}`
      );
    }
    if (!nonEmptyString(privacy.note)) {
      errors.push('privacy.note is required');
    }
  }
  const verification = config.verification;
  if (!isPlainObject(verification)) {
    errors.push('verification is required');
  } else {
    if (verification.script !== 'scripts/ci/rum-core-web-vitals.mjs') {
      errors.push(
        'verification.script must be scripts/ci/rum-core-web-vitals.mjs'
      );
    }
    if (verification.deployJob !== 'cd-stage11-rum-core-web-vitals') {
      errors.push(
        'verification.deployJob must be cd-stage11-rum-core-web-vitals'
      );
    }
    if (
      verification.artifact !== 'evidence-stage11-rum-core-web-vitals-<run_id>'
    ) {
      errors.push(
        'verification.artifact must be evidence-stage11-rum-core-web-vitals-<run_id>'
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
 * Evalua el skip path condicional por FRONTEND_ENABLED.
 *
 * @param {{ frontendEnabled?: string | boolean | null }} [input]
 */
export function evaluateActivation({ frontendEnabled } = {}) {
  // Strict literal contract to match workflow: vars.FRONTEND_ENABLED == 'true'
  const active = frontendEnabled === true || frontendEnabled === 'true';
  if (active) {
    return {
      kind: ACTIVATION_KIND,
      verdict: 'PASS',
      active: true,
      skipped: false,
      reason: 'frontend-enabled',
    };
  }
  return {
    kind: ACTIVATION_KIND,
    verdict: 'SKIPPED',
    active: false,
    skipped: true,
    reason: 'frontend-disabled',
  };
}

export function verifyRumCoreWebVitals({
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

  const clientPackageText = text('apps/client/package.json');
  let clientPackage = null;
  if (clientPackageText) {
    try {
      clientPackage = JSON.parse(clientPackageText);
    } catch {
      clientPackage = null;
    }
  }
  const packageOk = Boolean(
    clientPackage &&
    clientPackage.dependencies &&
    clientPackage.dependencies['web-vitals']
  );
  checks.webVitalsDependency = packageOk;
  if (!packageOk) {
    errors.push(
      'apps/client/package.json must declare the web-vitals dependency'
    );
  }

  const moduleText = text(config?.webVitals?.module ?? '');
  const moduleOk =
    typeof moduleText === 'string' &&
    moduleText.includes("from 'web-vitals'") &&
    REQUIRED_WEB_VITALS_EXPORTS.every((name) =>
      new RegExp(`\\b${name}\\b`).test(moduleText)
    ) &&
    moduleText.includes('VITE_FRONTEND_ENABLED') &&
    moduleText.includes('VITE_FARO_ENDPOINT') &&
    moduleText.includes('VITE_RUM_ENDPOINT') &&
    moduleText.includes('credentials') &&
    moduleText.includes("'omit'") &&
    !/document\.cookie/.test(moduleText) &&
    /consent/i.test(moduleText);
  checks.clientModule = moduleOk;
  if (!moduleOk) {
    errors.push(
      'client RUM module must integrate web-vitals, endpoints, fail-closed consent and no-cookie fetch'
    );
  }

  const wiredInOk = (config?.webVitals?.wiredIn ?? []).every((wiredPath) => {
    const wiredText = text(wiredPath);
    return Boolean(
      wiredText &&
      wiredText.includes("from './config/rum'") &&
      wiredText.includes('rum.init')
    );
  });
  checks.wiredIn = wiredInOk;
  if (!wiredInOk) {
    errors.push('apps/client/src/main.jsx must initialize the RUM client');
  }

  const unitTestText = text(config?.webVitals?.unitTest ?? '');
  checks.unitTest = Boolean(
    unitTestText &&
    unitTestText.includes('FRONTEND_ENABLED') &&
    /frontend-disabled/.test(unitTestText)
  );
  if (!checks.unitTest) {
    errors.push(
      'client RUM unit test must cover the frontend-disabled skip path'
    );
  }

  const envExampleText = text('apps/client/.env.example');
  const envExampleOk = Boolean(
    envExampleText &&
    envExampleText.includes('VITE_FRONTEND_ENABLED') &&
    envExampleText.includes('VITE_FARO_ENDPOINT') &&
    envExampleText.includes('VITE_RUM_ENDPOINT') &&
    envExampleText.includes('VITE_RUM_CONSENT')
  );
  checks.endpointConfig = envExampleOk;
  if (!envExampleOk) {
    errors.push(
      'apps/client/.env.example must document VITE_FRONTEND_ENABLED, VITE_FARO_ENDPOINT, VITE_RUM_ENDPOINT and VITE_RUM_CONSENT'
    );
  }

  const docText = text(config?.documentation?.doc ?? '');
  const docOk = Boolean(
    docText &&
    /Grafana Faro/i.test(docText) &&
    /web-vitals/i.test(docText) &&
    /50\s?000|50k/i.test(docText) &&
    /unverified|sin verificar|pendiente/i.test(docText) &&
    /PII/i.test(docText) &&
    /cookie/i.test(docText) &&
    /consent/i.test(docText) &&
    /FRONTEND_ENABLED/.test(docText) &&
    /skip|salta/i.test(docText) &&
    /own endpoint|endpoint propio/i.test(docText)
  );
  checks.documentation = docOk;
  if (!docOk) {
    errors.push(
      'doc must document Faro/web-vitals, 50k quota (unverified), privacy/consent, FRONTEND_ENABLED skip and own endpoint fallback'
    );
  }

  const traceText = text(config?.documentation?.traceability ?? '');
  checks.traceability = Boolean(
    traceText &&
    traceText.includes('cd-stage11-rum-core-web-vitals') &&
    /rum-core-web-vitals\.json/.test(traceText)
  );
  if (!checks.traceability) {
    errors.push(
      'traceability must reference cd-stage11-rum-core-web-vitals and the config'
    );
  }

  const pipelineText = text('docs/ci-cd/ci-cd-pipeline-empresarial.md');
  checks.pipeline = Boolean(
    pipelineText &&
    /cd-stage11-rum-core-web-vitals \[BLOCKING, cond\. skip no-frontend\] \(exists\)/.test(
      pipelineText
    )
  );
  if (!checks.pipeline) {
    errors.push(
      'pipeline doc must mark cd-stage11-rum-core-web-vitals [BLOCKING, cond. skip no-frontend] (exists)'
    );
  }

  const deployText = text('.github/workflows/deploy.yml');
  let deployJobOk = false;
  if (typeof deployText === 'string') {
    const jobIndex = deployText.search(/^ {2}cd-stage11-rum-core-web-vitals:/m);
    const jobText = jobIndex >= 0 ? deployText.slice(jobIndex) : '';
    const nextJob = jobText.slice(1).search(/^ {2}[a-zA-Z0-9_-]+:/m);
    const block = nextJob >= 0 ? jobText.slice(0, nextJob + 1) : jobText;
    deployJobOk =
      jobIndex >= 0 &&
      /if:\s*success\(\)\s*&&\s*vars\.FRONTEND_ENABLED == 'true'/.test(block) &&
      /scripts\/ci\/rum-core-web-vitals\.mjs verify/.test(block) &&
      block.includes(
        'evidence-stage11-rum-core-web-vitals-${{ github.run_id }}'
      ) &&
      /retention-days:\s*90/.test(block);
  }
  checks.deployJob = deployJobOk;
  if (!deployJobOk) {
    errors.push(
      'deploy.yml must define cd-stage11-rum-core-web-vitals with FRONTEND_ENABLED skip, verify script and 90d artifact'
    );
  }

  const activationEnabled = evaluateActivation({ frontendEnabled: 'true' });
  const activationDisabled = evaluateActivation({ frontendEnabled: 'false' });
  checks.skipPath =
    activationEnabled.verdict === 'PASS' &&
    activationEnabled.active === true &&
    activationDisabled.verdict === 'SKIPPED' &&
    activationDisabled.skipped === true;
  if (!checks.skipPath) {
    errors.push('skip path must be SKIPPED when FRONTEND_ENABLED is not true');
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
    change: 'cd-stage11-rum-core-web-vitals',
    generatedAt: nowDate.toISOString(),
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    checks,
    freeTier: {
      sessionsPerMonth: config?.freeTier?.sessionsPerMonth ?? null,
      quotaStatus: config?.freeTier?.quotaStatus ?? null,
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
  let config;
  try {
    config = readJson(configPath, 'config');
  } catch (error) {
    console.error(error.message);
    return 2;
  }
  if (subcommand === 'verify') {
    const report = verifyRumCoreWebVitals({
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
      `RUM Core Web Vitals setup ${report.verdict} (${report.errors.length} error(s))`
    );
    return report.verdict === 'PASS' ? 0 : 1;
  }
  if (subcommand === 'activation') {
    const flag = args['frontend-enabled'];
    if (flag === undefined || flag === true) {
      console.error(
        'Usage: rum-core-web-vitals.mjs activation --frontend-enabled <true|false>'
      );
      return 2;
    }
    const normalized = String(flag).trim().toLowerCase();
    if (normalized !== 'true' && normalized !== 'false') {
      console.error(`Invalid --frontend-enabled value: ${flag}`);
      return 2;
    }
    const report = {
      ...evaluateActivation({ frontendEnabled: normalized }),
      generatedAt: nowDate.toISOString(),
    };
    try {
      writeJson(args.out || DEFAULT_ACTIVATION_OUT_PATH, report);
    } catch (error) {
      console.error(error.message);
      return 2;
    }
    console.log(`RUM activation ${report.verdict} (${report.reason})`);
    return 0;
  }
  console.error('Usage: rum-core-web-vitals.mjs <verify|activation> [options]');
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
