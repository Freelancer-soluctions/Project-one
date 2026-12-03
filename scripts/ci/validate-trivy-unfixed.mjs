// scripts/ci/validate-trivy-unfixed.mjs
// Change ci-build-trivy-hardening: detecta vulnerabilidades CRITICAL/HIGH que el
// gate bloqueante de build.yml NO ve porque `--ignore-unfixed` las filtra
// (`--ignore-unfixed` == `--ignore-status affected,will_not_fix,fix_deferred,end_of_life`).
//
// Este script NO re-escanea: recibe el JSON de `trivy image --format json` (sin
// `--ignore-unfixed`) y falla si queda algún hallazgo CRITICAL/HIGH cuyo `Status`
// esté en {will_not_fix, fix_deferred, end_of_life} sin una excepción ACTIVA en
// `security/exceptions.yml` (tool: trivy, finding: <CVE>, expires >= hoy).
//
// Uso: node scripts/ci/validate-trivy-unfixed.mjs <trivy.json> [exceptions.yml]
// Exit 0 si no quedan hallazgos sin cubrir; exit 1 si queda alguno, o si el JSON
// o el YAML no existen / no parsean / tienen forma inesperada (fail-closed).
//
// Nota de realidad (Trivy >= 0.44): estos estados los emite el vendor del OS.
// Según la tabla de estados soportados de Trivy, `will_not_fix` y `fix_deferred`
// solo aparecen en Debian y RHEL (Alpine produce `fixed`/`affected`), y
// `end_of_life` tampoco aparece en Alpine. Con la base actual
// (`node:22-alpine`) este gate no tiene hallazgos que reportar; su valor es
// fail-closed para el día en que la base cambie a una distro que sí los emite.

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';

export const UNFIXED_STATUSES = new Set([
  'will_not_fix',
  'fix_deferred',
  'end_of_life',
]);

export const BLOCKING_SEVERITIES = new Set(['CRITICAL', 'HIGH']);

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * Fecha ISO de un string YYYY-MM-DD, o null si no es válida.
 * @param {unknown} value
 * @returns {Date | null}
 */
function parseDate(value) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  // Rechaza fechas que ruedan (2026-02-30 -> 2026-03-02).
  if (date.toISOString().slice(0, 10) !== value) return null;
  return date;
}

/**
 * Índice de excepciones de Trivy activas, por id de hallazgo.
 * Una excepción se considera activa si `tool` es `trivy`, `expires` es válida y
 * no ha vencido. El schema completo (owner, reason, ticket, máximo 90 días) lo
 * valida `security-exceptions-check`; aquí solo se aplica la supresión.
 * @param {unknown} doc contenido parseado de security/exceptions.yml
 * @param {string} today fecha de referencia YYYY-MM-DD
 * @returns {{ active: Map<string, object>, errors: string[] }}
 */
export function indexActiveExceptions(
  doc,
  today = new Date().toISOString().slice(0, 10)
) {
  const active = new Map();
  const errors = [];

  const todayDate = parseDate(today);
  if (!todayDate) {
    return { active, errors: [`fecha de referencia inválida: "${today}"`] };
  }

  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return {
      active,
      errors: ['el fichero de excepciones debe ser un mapa YAML'],
    };
  }
  if (!Array.isArray(doc.exceptions)) {
    return {
      active,
      errors: ['falta la clave `exceptions` o no es una lista'],
    };
  }

  for (const [index, entry] of doc.exceptions.entries()) {
    const label = `excepción #${index + 1}`;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`${label}: debe ser un mapa`);
      continue;
    }
    if (!isNonEmptyString(entry.tool) || !isNonEmptyString(entry.finding)) {
      errors.push(`${label}: faltan \`tool\` o \`finding\``);
      continue;
    }
    if (entry.tool !== 'trivy') continue;

    const expires = parseDate(entry.expires);
    if (!expires) {
      errors.push(`${label}: \`expires\` inválida ("${entry.expires}")`);
      continue;
    }
    if (expires < todayDate) continue; // vencida: no suprime

    active.set(entry.finding.trim(), entry);
  }

  return { active, errors };
}

/**
 * Hallazgos CRITICAL/HIGH en el grupo sin-fix de un reporte JSON de Trivy.
 * @param {unknown} report
 * @returns {{ findings: Array<object>, errors: string[] }}
 */
export function collectUnfixedFindings(report) {
  const errors = [];
  const findings = [];

  if (!report || typeof report !== 'object' || Array.isArray(report)) {
    return {
      findings,
      errors: ['el reporte de Trivy debe ser un objeto JSON'],
    };
  }
  if (!Array.isArray(report.Results)) {
    return {
      findings,
      errors: ['el reporte de Trivy no tiene `Results` (lista)'],
    };
  }

  for (const result of report.Results) {
    if (!result || typeof result !== 'object') {
      errors.push('un elemento de `Results` no es un objeto');
      continue;
    }
    const vulnerabilities = result.Vulnerabilities ?? [];
    if (!Array.isArray(vulnerabilities)) {
      errors.push(
        `\`Results[].Vulnerabilities\` no es una lista en "${result.Target ?? '?'}"`
      );
      continue;
    }
    for (const vuln of vulnerabilities) {
      if (!vuln || typeof vuln !== 'object') {
        errors.push('una vulnerabilidad no es un objeto');
        continue;
      }
      const status =
        typeof vuln.Status === 'string' ? vuln.Status.toLowerCase() : '';
      if (!UNFIXED_STATUSES.has(status)) continue;
      if (!BLOCKING_SEVERITIES.has(String(vuln.Severity).toUpperCase()))
        continue;

      findings.push({
        id: vuln.VulnerabilityID ?? '?',
        severity: vuln.Severity,
        status,
        packageName: vuln.PkgName ?? '?',
        installedVersion: vuln.InstalledVersion ?? '?',
        target: result.Target ?? '?',
      });
    }
  }

  return { findings, errors };
}

/**
 * Filtra los hallazgos sin-fix que no están cubiertos por una excepción activa.
 * @param {object[]} findings
 * @param {Map<string, object>} active
 * @returns {object[]}
 */
export function unsuppressed(findings, active) {
  return findings.filter((finding) => !active.has(finding.id));
}

function readOrFail(filePath, label) {
  try {
    return readFileSync(filePath, 'utf8');
  } catch (err) {
    console.error(`❌ No se pudo leer ${label}: ${filePath}`);
    console.error(`   ${err.message}`);
    process.exit(1);
  }
}

function main() {
  const reportPath = process.argv[2];
  const exceptionsPath = process.argv[3] ?? 'security/exceptions.yml';

  if (!reportPath) {
    console.error(
      'Usage: node scripts/ci/validate-trivy-unfixed.mjs <trivy.json> [exceptions.yml]'
    );
    process.exit(1);
  }

  let report;
  try {
    report = JSON.parse(readOrFail(reportPath, 'el reporte de Trivy'));
  } catch (err) {
    console.error(`❌ El reporte de Trivy no es JSON válido: ${reportPath}`);
    console.error(`   ${err.message}`);
    process.exit(1);
  }

  let exceptionsDoc;
  try {
    exceptionsDoc = parse(readOrFail(exceptionsPath, 'las excepciones'));
  } catch (err) {
    console.error(
      `❌ El fichero de excepciones no es YAML válido: ${exceptionsPath}`
    );
    console.error(`   ${String(err.message).split('\n')[0]}`);
    process.exit(1);
  }

  const { active, errors: exceptionErrors } =
    indexActiveExceptions(exceptionsDoc);
  const { findings, errors: reportErrors } = collectUnfixedFindings(report);
  const errors = [...exceptionErrors, ...reportErrors];

  if (errors.length > 0) {
    console.error(
      '❌ La verificación de hallazgos sin-fix no puede completarse:'
    );
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  const remaining = unsuppressed(findings, active);

  if (remaining.length > 0) {
    console.error(
      `❌ ${remaining.length} hallazgo(s) CRITICAL/HIGH sin fix (will_not_fix/fix_deferred/end_of_life) sin excepción activa:`
    );
    for (const finding of remaining) {
      console.error(
        `  - ${finding.id} [${finding.severity}/${finding.status}] ${finding.packageName}@${finding.installedVersion} (${finding.target})`
      );
    }
    console.error(
      '  Para aceptar el riesgo: añade una entrada `tool: trivy` + `finding: <CVE>` (con owner, reason y expires ≤ 90 días) ' +
        'en security/exceptions.yml y referencia el ticket (docs/CONTEXT-CICD.md §29).'
    );
    process.exit(1);
  }

  console.log(
    `✅ Sin hallazgos CRITICAL/HIGH sin fix fuera de excepciones activas ` +
      `(${findings.length} en el grupo, todos cubiertos por excepción o inexistentes).`
  );
  process.exit(0);
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  main();
}
