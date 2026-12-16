#!/usr/bin/env node

// ============================================================================
// security-dast.mjs — guardas fail-closed del DAST Active Scan (Stage 7).
// Change `ci-stage7-dast-active-scan`.
// ============================================================================
// Subcomandos:
//   guard-target    verifica que el target sea SOLO staging (nunca producción)
//   validate-config valida zap-af.yaml: auth, límites obligatorios, monitor
//                   tests, in-memory stats en el workflow y reportes
//   render-config   sustituye variables de entorno (sin versionar secretos)
//   verdict         falla si hay hallazgos critical/high o reporte ausente
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

export const REQUIRED_LIMITS = [
  'maxScanDurationInMins',
  'maxRuleDurationInMins',
  'threadPerHost',
  'delayInMs',
];
export const ALLOWED_AUTH_METHODS = new Set([
  'form',
  'json',
  'script',
  'browser',
]);

export function parseArgs(argv) {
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

/**
 * Valida la config ZAP Automation Framework y su acoplamiento con el workflow.
 *
 * @param {string} yamlText
 * @param {{workflowText?: string}} [options]
 * @returns {{ok: boolean, errors: string[], summary: object|null}}
 */
export function validateZapConfig(yamlText, { workflowText = '' } = {}) {
  const errors = [];
  let doc;
  try {
    doc = parse(yamlText);
  } catch (error) {
    return {
      ok: false,
      errors: [
        `YAML inválido: ${error instanceof Error ? error.message : String(error)}`,
      ],
      summary: null,
    };
  }
  if (!doc || typeof doc !== 'object') {
    return { ok: false, errors: ['config vacía o inválida'], summary: null };
  }

  const contexts = doc.env?.contexts;
  if (!Array.isArray(contexts) || contexts.length === 0) {
    errors.push('sin env.contexts');
  } else {
    const context = contexts[0];
    if (!Array.isArray(context.urls) || context.urls.length === 0) {
      errors.push('context sin urls');
    }
    const auth = context.authentication;
    if (!auth || typeof auth !== 'object') {
      errors.push('context sin authentication (scan anónimo no aceptado)');
    } else {
      if (!ALLOWED_AUTH_METHODS.has(auth.method)) {
        errors.push(
          `método de auth inválido: ${String(auth.method)} (esperado form/json/script/browser)`
        );
      }
      const params = auth.parameters ?? {};
      if (!params.loginRequestUrl && !params.loginPageUrl && !params.script) {
        errors.push('auth sin parámetros de login/script');
      }
      if (!Array.isArray(context.users) || context.users.length === 0) {
        errors.push('auth sin users configurados');
      } else {
        const credentials = context.users[0]?.credentials ?? {};
        if (!credentials.username || !credentials.password) {
          errors.push('user de auth sin credentials');
        }
      }
    }
    if (
      !Array.isArray(context.excludePaths) ||
      !context.excludePaths.some((entry) =>
        /delete|remove|logout/i.test(String(entry))
      )
    ) {
      errors.push('excludePaths no excluye endpoints destructivos');
    }
  }

  const jobs = Array.isArray(doc.jobs) ? doc.jobs : [];
  const activeScan = jobs.find((job) => job?.type === 'activeScan');
  let summary = null;
  if (!activeScan) {
    errors.push('sin job activeScan');
  } else {
    const params = activeScan.parameters ?? {};
    for (const key of REQUIRED_LIMITS) {
      const value = params[key];
      if (!Number.isFinite(value) || value <= 0) {
        errors.push(
          `límite obligatorio ausente o por defecto (0/unlimited): ${key}`
        );
      }
    }
    if (Number.isFinite(params.threadPerHost) && params.threadPerHost > 2) {
      errors.push(
        'threadPerHost debe ser <= 2 (límite conservador de staging)'
      );
    }
    const strength =
      activeScan.policyDefinition?.defaultStrength ??
      params.policyDefinition?.defaultStrength ??
      params.defaultStrength;
    if (!strength) {
      errors.push('sin defaultStrength (reducción de intensidad)');
    }

    const monitorTests = (
      Array.isArray(activeScan.tests) ? activeScan.tests : []
    ).filter((test) => test?.type === 'monitor');
    if (
      !monitorTests.some((test) =>
        String(test.statistic ?? '').startsWith('stats.responseTime')
      )
    ) {
      errors.push('sin Monitor Job Test sobre stats.responseTime');
    }
    if (
      !monitorTests.some((test) =>
        /^stats\.code\.5\d\d$/.test(String(test.statistic ?? ''))
      )
    ) {
      errors.push('sin Monitor Job Test sobre stats.code 5xx');
    }
    if (
      monitorTests.length === 0 ||
      monitorTests.some(
        (test) =>
          !Number.isFinite(test.threshold) ||
          test.threshold <= 0 ||
          !test.onFail
      )
    ) {
      errors.push('Monitor Job Test sin threshold/onFail válidos');
    }
    if (!monitorTests.some((test) => test.onFail === 'error')) {
      errors.push('Monitor Job Test sin onFail=error (no corta el scan)');
    }
    summary = {
      limits: {
        maxScanDurationInMins: params.maxScanDurationInMins,
        maxRuleDurationInMins: params.maxRuleDurationInMins,
        threadPerHost: params.threadPerHost,
        delayInMs: params.delayInMs,
      },
      monitorTests: monitorTests.length,
    };
  }

  const reportTemplates = jobs
    .filter((job) => job?.type === 'report')
    .map((job) => job?.parameters?.template);
  if (
    !reportTemplates.includes('traditional-json') &&
    !reportTemplates.includes('sarif-json')
  ) {
    errors.push('sin report JSON/SARIF');
  }
  if (!reportTemplates.includes('sarif-json')) {
    errors.push('sin report SARIF');
  }

  if (!String(workflowText).includes('stats.inMemory.enabled=true')) {
    errors.push(
      'in-memory statistics no habilitadas: falta -config stats.inMemory.enabled=true en el workflow'
    );
  }

  return { ok: errors.length === 0, errors, summary };
}

/**
 * Whitelist de host: SOLO staging, nunca producción.
 *
 * @param {{targetUrl?: string, stagingUrl?: string, prodUrl?: string}} input
 * @returns {{ok: boolean, errors: string[], targetOrigin?: string}}
 */
export function validateStagingTarget({ targetUrl, stagingUrl, prodUrl }) {
  const errors = [];
  if (!stagingUrl) errors.push('STAGING_URL ausente (fail-closed)');
  if (!targetUrl) errors.push('target ausente (fail-closed)');
  if (errors.length > 0) return { ok: false, errors };

  let target;
  let staging;
  try {
    target = new URL(targetUrl);
    staging = new URL(stagingUrl);
  } catch {
    return { ok: false, errors: ['URL de target/staging inválida'] };
  }
  if (target.protocol !== 'https:') {
    errors.push('el target no usa https (fail-closed)');
  }
  if (target.origin !== staging.origin) {
    errors.push(
      `target ${target.origin} no coincide con staging ${staging.origin} (fail-closed)`
    );
  }
  if (/prod/i.test(target.hostname)) {
    errors.push('el target parece producción (hostname contiene prod)');
  }
  if (prodUrl) {
    let prod;
    try {
      prod = new URL(prodUrl);
    } catch {
      errors.push('PROD_URL inválido (fail-closed)');
      return { ok: false, errors };
    }
    if (prod.origin === staging.origin) {
      errors.push('STAGING_URL coincide con PROD_URL (fail-closed)');
    }
    if (target.origin === prod.origin) {
      errors.push('el target coincide con producción (bloqueado)');
    }
  }
  return {
    ok: errors.length === 0,
    errors,
    targetOrigin: target.origin,
  };
}

/**
 * Renderiza la plantilla sustituyendo ${VAR} desde env (falla si falta).
 *
 * @param {string} templateText
 * @param {Record<string, string|undefined>} env
 * @returns {string}
 */
export function renderZapConfig(templateText, env = process.env) {
  const required = ['STAGING_URL', 'ZAP_USERNAME', 'ZAP_PASSWORD'];
  const missing = required.filter((key) => !env[key]);
  if (missing.length > 0) {
    throw new Error(`variables ausentes para render: ${missing.join(', ')}`);
  }
  const replaceValue = (key) => {
    if (env[key] === undefined || env[key] === '') {
      throw new Error(`variable ausente para render: ${key}`);
    }
    return String(env[key]);
  };
  // Primero valores entrecomillados ('${VAR}' o "${VAR}") → string YAML seguro.
  return templateText
    .replace(/(['"])\$\{([A-Z][A-Z0-9_]*)\}\1/g, (_match, _quote, key) =>
      JSON.stringify(replaceValue(key))
    )
    .replace(/\$\{([A-Z][A-Z0-9_]*)\}/g, (_match, key) => replaceValue(key));
}

/**
 * Evalúa el report JSON tradicional de ZAP (fail-closed en critical/high).
 *
 * @param {string} reportText
 * @returns {{ok: boolean, errors: string[], counts: object, findings: Array}}
 */
export function evaluateZapReport(reportText) {
  const counts = { criticalOrHigh: 0, medium: 0, low: 0, info: 0 };
  if (typeof reportText !== 'string' || reportText.trim() === '') {
    return {
      ok: false,
      errors: ['reporte JSON ausente o vacío (fail-closed)'],
      counts,
      findings: [],
    };
  }
  let report;
  try {
    report = JSON.parse(reportText);
  } catch (error) {
    return {
      ok: false,
      errors: [
        `reporte JSON inválido: ${error instanceof Error ? error.message : String(error)}`,
      ],
      counts,
      findings: [],
    };
  }
  const alerts = [];
  const sites = Array.isArray(report?.site) ? report.site : [];
  for (const site of sites) {
    for (const alert of Array.isArray(site?.alerts) ? site.alerts : []) {
      alerts.push({ ...alert, site: site?.['@name'] ?? '' });
    }
  }
  if (Array.isArray(report?.alerts)) {
    alerts.push(...report.alerts);
  }
  for (const alert of alerts) {
    const riskCode = Number(alert.riskcode ?? alert.riskCode ?? 0);
    if (riskCode >= 3) counts.criticalOrHigh += 1;
    else if (riskCode === 2) counts.medium += 1;
    else if (riskCode === 1) counts.low += 1;
    else counts.info += 1;
  }
  const findings = alerts
    .filter((alert) => Number(alert.riskcode ?? alert.riskCode ?? 0) >= 3)
    .map((alert) => ({
      name: alert.name ?? alert.alert ?? 'unknown',
      risk: alert.riskdesc ?? `riskcode ${alert.riskcode ?? alert.riskCode}`,
      url: alert.url ?? '',
    }));
  if (findings.length > 0) {
    return {
      ok: false,
      errors: [
        `${findings.length} hallazgo(s) critical/high bloquean el gate (fail-closed)`,
      ],
      counts,
      findings: findings.slice(0, 20),
    };
  }
  return { ok: true, errors: [], counts, findings: [] };
}

function readFileOrNull(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

function runCli(argv) {
  const [command, ...rest] = argv;
  const args = parseArgs(rest);

  if (command === 'guard-target') {
    const result = validateStagingTarget({
      targetUrl: args.target,
      stagingUrl: args.staging,
      prodUrl: args.prod || '',
    });
    if (!result.ok) {
      console.error('❌ DAST target guard (fail-closed):');
      for (const error of result.errors) console.error(`   ${error}`);
      return 1;
    }
    console.log(`✅ DAST target es staging (${result.targetOrigin})`);
    return 0;
  }

  if (command === 'validate-config') {
    const configPath = args.config || 'zap-af.yaml';
    const workflowPath = args.workflow || '.github/workflows/deploy.yml';
    const configText = readFileOrNull(configPath);
    if (configText === null) {
      console.error(`❌ No existe config ZAP: ${configPath}`);
      return 1;
    }
    const workflowText = readFileOrNull(workflowPath) ?? '';
    const result = validateZapConfig(configText, { workflowText });
    if (!result.ok) {
      console.error(
        '❌ ZAP Automation Framework config inválida (fail-closed):'
      );
      for (const error of result.errors) console.error(`   ${error}`);
      return 1;
    }
    console.log(
      `✅ ZAP AF config válida: límites ${JSON.stringify(result.summary.limits)}, ${result.summary.monitorTests} monitor tests`
    );
    return 0;
  }

  if (command === 'render-config') {
    const templatePath = args.template || 'zap-af.yaml';
    const outPath = args.out || '.zap-runtime/zap-af.yaml';
    const template = readFileOrNull(templatePath);
    if (template === null) {
      console.error(`❌ No existe plantilla ZAP: ${templatePath}`);
      return 1;
    }
    try {
      const rendered = renderZapConfig(template, process.env);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, rendered, { mode: 0o600 });
      console.log(`✅ Config ZAP renderizada en ${outPath}`);
      return 0;
    } catch (error) {
      console.error(
        `❌ No se pudo renderizar config ZAP: ${error instanceof Error ? error.message : String(error)}`
      );
      return 1;
    }
  }

  if (command === 'verdict') {
    const reportPath = args.report || 'reports/dast/zap-af-report.json';
    const reportText = readFileOrNull(reportPath);
    if (reportText === null) {
      console.error(`❌ Reporte ZAP ausente (${reportPath}): fail-closed`);
      return 1;
    }
    const result = evaluateZapReport(reportText);
    if (!result.ok) {
      console.error('❌ DAST verdict fail-closed:');
      for (const error of result.errors) console.error(`   ${error}`);
      for (const finding of result.findings) {
        console.error(`   - ${finding.risk}: ${finding.name} ${finding.url}`);
      }
      return 1;
    }
    console.log(
      `✅ DAST verdict OK: ${result.counts.criticalOrHigh} critical/high, ${result.counts.medium} medium, ${result.counts.low} low`
    );
    return 0;
  }

  console.error(
    'Uso: node scripts/ci/security-dast.mjs <guard-target|validate-config|render-config|verdict> [--flags]'
  );
  return 1;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
