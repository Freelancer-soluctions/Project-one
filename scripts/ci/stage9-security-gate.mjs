#!/usr/bin/env node

// ============================================================================
// stage9-security-gate.mjs — Stage 9 security gate (fail-closed).
// Change `cd-stage9-security-gate`.
// ============================================================================
// Consume artifacts de Stage 7 SECURITY:
//   - DAST: `evidence-security-dast-active-scan-<run_id>` → zap-af-report.json
//     (producido por `ci-stage7-dast-active-scan`).
//   - Prowler: `evidence-security-cloud-posture-prowler-<run_id>` → CSV
//     (producido por `ci-stage7-cloud-posture-prowler`).
// Emite veredicto FAIL-CLOSED por threshold de severidad configurable
// (default: 0 críticos / 0 altos). Artifact ausente, formato inválido,
// threshold inválido o hallazgo por encima del threshold → FAIL.
//
// Uso:
//   node scripts/ci/stage9-security-gate.mjs \
//     --dast-dir stage9-evidence/dast --prowler-dir stage9-evidence/prowler \
//     [--max-critical 0] [--max-high 0] \
//     [--out stage9-reports/security-gate.json]
// Exit 0 PASS, 1 FAIL.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPORT_KIND = 'stage9-security-gate';
export const DEFAULT_MAX_CRITICAL = 0;
export const DEFAULT_MAX_HIGH = 0;
export const DAST_REPORT_NAME = 'zap-af-report.json';

function listFilesRecursive(dir, predicate) {
  const result = [];
  if (!dir || !fs.existsSync(dir)) return result;
  const walk = (target) => {
    let stat;
    try {
      stat = fs.statSync(target);
    } catch {
      return;
    }
    if (stat.isDirectory()) {
      for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        walk(path.join(target, entry.name));
      }
      return;
    }
    if (stat.isFile() && predicate(target)) result.push(target);
  };
  walk(path.resolve(dir));
  return result.sort();
}

function emptyCounts() {
  return { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
}

function normalizeSeverity(value) {
  const text = String(value ?? '')
    .trim()
    .toLowerCase();
  if (text === 'critical' || text === 'crit') return 'critical';
  if (text === 'high') return 'high';
  if (text === 'medium' || text === 'moderate') return 'medium';
  if (text === 'low') return 'low';
  if (text === 'informational' || text === 'info') return 'info';
  return '';
}

/**
 * Evalúa el reporte JSON de ZAP (por severidad crítico/alto).
 *
 * @param {string} reportText
 */
export function evaluateDastReport(reportText) {
  const counts = emptyCounts();
  const findings = [];
  if (typeof reportText !== 'string' || reportText.trim() === '') {
    return {
      ok: false,
      errors: ['reporte DAST ausente o vacío (fail-closed)'],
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
        `reporte DAST JSON inválido: ${error instanceof Error ? error.message : String(error)}`,
      ],
      counts,
      findings: [],
    };
  }
  const alerts = [];
  const sites = Array.isArray(report?.site) ? report.site : [];
  for (const site of sites) {
    for (const alert of Array.isArray(site?.alerts) ? site.alerts : []) {
      alerts.push(alert);
    }
  }
  if (Array.isArray(report?.alerts)) alerts.push(...report.alerts);

  for (const alert of alerts) {
    const riskCode = Number(alert?.riskcode ?? alert?.riskCode ?? 0);
    const riskDesc = String(alert?.riskdesc ?? alert?.risk ?? '').toLowerCase();
    let severity = 'info';
    if (riskCode >= 4 || riskDesc.startsWith('critical')) severity = 'critical';
    else if (riskCode === 3 || riskDesc.startsWith('high')) severity = 'high';
    else if (riskCode === 2 || riskDesc.startsWith('medium'))
      severity = 'medium';
    else if (riskCode === 1 || riskDesc.startsWith('low')) severity = 'low';
    counts[severity] += 1;
    if (severity === 'critical' || severity === 'high') {
      findings.push({
        severity,
        name: String(alert?.name ?? alert?.alert ?? 'unknown'),
        risk: String(alert?.riskdesc ?? alert?.risk ?? `riskcode ${riskCode}`),
        url: String(alert?.url ?? ''),
      });
    }
  }
  return { ok: true, errors: [], counts, findings };
}

/**
 * Parser CSV mínimo (RFC 4180: comillas, comas y comillas escapadas).
 *
 * @param {string} text
 * @returns {string[][]}
 */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const source = typeof text === 'string' ? text : '';
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
    } else {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  }
  return rows;
}

/**
 * Evalúa el CSV de Prowler: solo cuentan filas STATUS=FAIL por SEVERITY.
 *
 * @param {string} csvText
 */
export function evaluateProwlerCsv(csvText) {
  const counts = emptyCounts();
  const findings = [];
  const rows = parseCsv(csvText);
  if (rows.length === 0) {
    return {
      ok: false,
      errors: ['CSV Prowler vacío (fail-closed)'],
      counts,
      findings: [],
    };
  }
  const header = rows[0].map((cell) => cell.trim().toUpperCase());
  const severityIndex = header.indexOf('SEVERITY');
  const statusIndex = header.indexOf('STATUS');
  if (severityIndex === -1 || statusIndex === -1) {
    return {
      ok: false,
      errors: [
        'CSV Prowler sin columnas SEVERITY/STATUS (formato no reconocido, fail-closed)',
      ],
      counts,
      findings: [],
    };
  }
  const checkIndex = header.findIndex((name) =>
    ['CHECK_ID', 'CHECK', 'CHECKID'].includes(name)
  );
  const uidIndex = header.findIndex((name) =>
    ['RESOURCE_UID', 'RESOURCE_ID', 'ACCOUNT_UID'].includes(name)
  );
  for (const cells of rows.slice(1)) {
    const status = String(cells[statusIndex] ?? '')
      .trim()
      .toUpperCase();
    if (status !== 'FAIL') continue;
    const severity = normalizeSeverity(cells[severityIndex]);
    if (!severity) {
      // Severidad no reconocida: fail-closed (se trata como high bloqueante).
      counts.high += 1;
      findings.push({
        severity: 'unknown',
        check: checkIndex >= 0 ? String(cells[checkIndex] ?? '') : '',
        resource: uidIndex >= 0 ? String(cells[uidIndex] ?? '') : '',
      });
      continue;
    }
    counts[severity] += 1;
    if (severity === 'critical' || severity === 'high') {
      findings.push({
        severity,
        check: checkIndex >= 0 ? String(cells[checkIndex] ?? '') : '',
        resource: uidIndex >= 0 ? String(cells[uidIndex] ?? '') : '',
      });
    }
  }
  return { ok: true, errors: [], counts, findings };
}

function parseThreshold(value, fallback) {
  const raw =
    value === undefined || value === null || String(value).trim() === ''
      ? String(fallback)
      : String(value).trim();
  if (!/^\d+$/.test(raw)) {
    return { ok: false, value: fallback, raw };
  }
  return { ok: true, value: Number.parseInt(raw, 10), raw };
}

/**
 * Evalúa el gate completo: DAST + Prowler + thresholds (fail-closed).
 *
 * @param {{dastDir?: string, prowlerDir?: string, maxCritical?: number|string, maxHigh?: number|string, now?: Date|string}} input
 */
export function evaluateSecurityGate({
  dastDir = 'stage9-evidence/dast',
  prowlerDir = 'stage9-evidence/prowler',
  maxCritical = DEFAULT_MAX_CRITICAL,
  maxHigh = DEFAULT_MAX_HIGH,
  now = new Date(),
} = {}) {
  const errors = [];
  const criticalThreshold = parseThreshold(maxCritical, DEFAULT_MAX_CRITICAL);
  const highThreshold = parseThreshold(maxHigh, DEFAULT_MAX_HIGH);
  if (!criticalThreshold.ok) {
    errors.push(
      `threshold inválido --max-critical: "${criticalThreshold.raw}" (debe ser entero >= 0, fail-closed)`
    );
  }
  if (!highThreshold.ok) {
    errors.push(
      `threshold inválido --max-high: "${highThreshold.raw}" (debe ser entero >= 0, fail-closed)`
    );
  }

  // --- DAST (Stage 7) ---
  const dastFiles = listFilesRecursive(
    dastDir,
    (file) => path.basename(file) === DAST_REPORT_NAME
  );
  const dast = {
    present: dastFiles.length > 0,
    dir: dastDir,
    reportFile: dastFiles[0] ? path.basename(dastFiles[0]) : null,
    counts: emptyCounts(),
    findings: [],
  };
  if (!dast.present) {
    errors.push(
      `DAST artifact ausente en ${dastDir}: falta ${DAST_REPORT_NAME} (fail-closed)`
    );
  } else {
    let text = '';
    try {
      text = fs.readFileSync(dastFiles[0], 'utf8');
    } catch (error) {
      errors.push(
        `no se pudo leer ${DAST_REPORT_NAME}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
    const result = evaluateDastReport(text);
    dast.counts = result.counts;
    dast.findings = result.findings;
    errors.push(...result.errors);
    if (
      criticalThreshold.ok &&
      result.counts.critical > criticalThreshold.value
    ) {
      errors.push(
        `DAST: ${result.counts.critical} hallazgo(s) critical > threshold ${criticalThreshold.value} (fail-closed)`
      );
    }
    if (highThreshold.ok && result.counts.high > highThreshold.value) {
      errors.push(
        `DAST: ${result.counts.high} hallazgo(s) high > threshold ${highThreshold.value} (fail-closed)`
      );
    }
  }

  // --- Prowler (Stage 7, scheduled-security) ---
  const csvFiles = listFilesRecursive(prowlerDir, (file) =>
    file.toLowerCase().endsWith('.csv')
  );
  const prowler = {
    present: csvFiles.length > 0,
    dir: prowlerDir,
    files: csvFiles.map((file) => path.basename(file)),
    counts: emptyCounts(),
    findings: [],
  };
  if (!prowler.present) {
    errors.push(
      `Prowler artifact ausente en ${prowlerDir}: no hay CSV de Prowler (fail-closed)`
    );
  } else {
    for (const file of csvFiles) {
      let text = '';
      try {
        text = fs.readFileSync(file, 'utf8');
      } catch (error) {
        errors.push(
          `no se pudo leer ${path.basename(file)}: ${error instanceof Error ? error.message : String(error)}`
        );
        continue;
      }
      const result = evaluateProwlerCsv(text);
      for (const key of Object.keys(prowler.counts)) {
        prowler.counts[key] += result.counts[key] ?? 0;
      }
      prowler.findings.push(...result.findings);
      errors.push(...result.errors);
    }
    if (
      criticalThreshold.ok &&
      prowler.counts.critical > criticalThreshold.value
    ) {
      errors.push(
        `Prowler: ${prowler.counts.critical} hallazgo(s) critical > threshold ${criticalThreshold.value} (fail-closed)`
      );
    }
    if (highThreshold.ok && prowler.counts.high > highThreshold.value) {
      errors.push(
        `Prowler: ${prowler.counts.high} hallazgo(s) high > threshold ${highThreshold.value} (fail-closed)`
      );
    }
  }

  return {
    version: 1,
    kind: REPORT_KIND,
    generatedAt:
      now instanceof Date ? now.toISOString() : new Date(now).toISOString(),
    verdict: errors.length === 0 ? 'PASS' : 'FAIL',
    thresholds: {
      maxCritical: criticalThreshold.value,
      maxHigh: highThreshold.value,
    },
    dast,
    prowler,
    errors,
  };
}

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
      args[token.slice(2)] = 'true';
    }
  }
  return args;
}

function runCli(argv) {
  const args = parseArgs(argv);
  const report = evaluateSecurityGate({
    dastDir: args['dast-dir'] || 'stage9-evidence/dast',
    prowlerDir: args['prowler-dir'] || 'stage9-evidence/prowler',
    maxCritical:
      args['max-critical'] ?? process.env.STAGE9_SECURITY_MAX_CRITICAL ?? 0,
    maxHigh: args['max-high'] ?? process.env.STAGE9_SECURITY_MAX_HIGH ?? 0,
  });
  const outPath = path.resolve(args.out || 'stage9-reports/security-gate.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`);

  const dast = report.dast.counts;
  const prowler = report.prowler.counts;
  if (report.verdict === 'PASS') {
    console.log(
      `✅ Stage 9 security gate PASS: DAST critical=${dast.critical} high=${dast.high}; Prowler critical=${prowler.critical} high=${prowler.high} (thresholds critical<=${report.thresholds.maxCritical}, high<=${report.thresholds.maxHigh}) → ${outPath}`
    );
    return 0;
  }
  console.error('❌ Stage 9 security gate FAIL (fail-closed):');
  for (const error of report.errors) console.error(`   ${error}`);
  console.error(`   report=${outPath}`);
  return 1;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
