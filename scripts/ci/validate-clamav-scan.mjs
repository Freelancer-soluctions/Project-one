// scripts/ci/validate-clamav-scan.mjs
// Change ci-build-malware-scan: convierte la salida de `clamscan` en un veredicto
// bloqueante, con supresiones solo a través de `security/exceptions.yml`.
//
// El step de CI ejecuta:
//   docker run --rm -v <rootfs>:/scan:ro --entrypoint clamscan <clamav> \
//     --recursive --infected --no-summary /scan > clamav-report.txt
// y este script decide:
//   - sin líneas `... FOUND` → exit 0 (imagen limpia).
//   - con detecciones → solo pasan si cada firma tiene una excepción ACTIVA
//     (`tool: clamav`, `finding` = nombre de la firma, `expires >= hoy`) en
//     `security/exceptions.yml`; si no, exit 1 con el listado.
//   - fail-closed: reporte inexistente, línea con `FOUND` que no parsea, o YAML
//     de excepciones inválido/no parseable → exit 1.
//
// Uso: node scripts/ci/validate-clamav-scan.mjs [clamav-report.txt] [exceptions.yml]

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';

export const SCAN_ROOT = '/scan';
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
// `/scan/usr/lib/x: Win.Test.EICAR_HDB-1 FOUND` — el path es greedy para
// tolerar `:` dentro de nombres de fichero.
const FOUND_LINE = /^(.+):\s(\S+)\s+FOUND$/;

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function parseDate(value) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  if (date.toISOString().slice(0, 10) !== value) return null;
  return date;
}

/**
 * Extrae las detecciones de la salida de `clamscan`.
 * @param {string} text
 * @returns {{ detections: Array<{ signature: string, path: string }>, errors: string[] }}
 */
export function parseClamscanReport(text) {
  const detections = [];
  const errors = [];

  if (typeof text !== 'string') {
    return { detections, errors: ['el reporte de clamscan no es texto'] };
  }

  const lines = text.split(/\r?\n/);
  lines.forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (line === '') return;

    const match = line.match(FOUND_LINE);
    if (!match) {
      errors.push(
        `línea ${index + 1} con salida inesperada de clamscan: "${line}"`
      );
      return;
    }

    let filePath = match[1].trim();
    if (filePath.startsWith(`${SCAN_ROOT}/`)) {
      filePath = filePath.slice(SCAN_ROOT.length + 1);
    } else if (filePath === SCAN_ROOT) {
      filePath = '.';
    }

    detections.push({ signature: match[2], path: filePath });
  });

  return { detections, errors };
}

/**
 * Excepciones activas de ClamAV, indexadas por firma.
 * El schema completo (owner, reason, ticket, ≤ 90 días) lo valida
 * `security-exceptions-check`; aquí solo se aplica la supresión.
 * @param {unknown} doc
 * @param {string} today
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
    if (entry.tool !== 'clamav') continue;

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
 * @param {Array<{ signature: string, path: string }>} detections
 * @param {Map<string, object>} active
 */
export function unsuppressed(detections, active) {
  return detections.filter((detection) => !active.has(detection.signature));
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
  const reportPath = process.argv[2] ?? 'clamav-report.txt';
  const exceptionsPath = process.argv[3] ?? 'security/exceptions.yml';

  const report = readOrFail(reportPath, 'el reporte de clamscan');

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

  const { detections, errors: parseErrors } = parseClamscanReport(report);
  const { active, errors: exceptionErrors } =
    indexActiveExceptions(exceptionsDoc);
  const errors = [...parseErrors, ...exceptionErrors];

  if (errors.length > 0) {
    console.error('❌ La verificación de malware no puede completarse:');
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  const remaining = unsuppressed(detections, active);

  if (remaining.length > 0) {
    console.error(
      `❌ ${remaining.length} detección(es) de malware en las capas de la imagen sin excepción activa:`
    );
    for (const detection of remaining) {
      console.error(`  - ${detection.signature} → /${detection.path}`);
    }
    console.error(
      '  Si es un falso positivo: añade una entrada `tool: clamav` + `finding: <firma>` (owner, reason, ' +
        'expires ≤ 90 días, ticket) en security/exceptions.yml. Si es real: no se despliega.'
    );
    process.exit(1);
  }

  if (detections.length === 0) {
    console.log(
      '✅ Sin malware en las capas de la imagen (clamscan no reportó detecciones).'
    );
  } else {
    console.log(
      `✅ ${detections.length} detección(es) de malware cubiertas por excepción activa en security/exceptions.yml.`
    );
  }
  process.exit(0);
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  main();
}
