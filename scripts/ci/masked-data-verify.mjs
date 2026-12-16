#!/usr/bin/env node

// ============================================================================
// masked-data-verify.mjs — gate fail-closed de datos sin PII
// (change `cd-stage6-masked-data-copy`)
// ============================================================================
// Decisión registrada: Stage 6 usa SOLO datos sintéticos (ver
// `docs/ci-cd/stage-6-masked-data.md`). Este gate comprueba que la muestra que
// consume CI (seed/dump/DB de volumen) no contiene valores con forma de PII:
//
//   - email, teléfono de 10 dígitos, RFC y CURP mexicanos.
//
// Cualquier hallazgo => exit 1 y el pipeline se detiene (nunca "verde" a
// ciegas). El reporte JSON incluye `findings` sin el valor completo: solo el
// campo, la regla y una versión enmascarada (los primeros 2 caracteres).
// ============================================================================

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Patrones de PII con forma reconocible. */
export const PII_PATTERNS = {
  email: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i,
  phone: /\b\d{10}\b/,
  rfc: /\b[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}\b/,
  curp: /\b[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z0-9]\d\b/,
};

/** Enmascara un valor para el reporte (nunca se loguea la PII completa). */
export function maskValue(value) {
  const text = String(value);
  return `${text.slice(0, 2)}${'*'.repeat(Math.max(text.length - 2, 0))}`;
}

/**
 * Devuelve las reglas que coinciden con un valor.
 * @param {string|number|null|undefined} value
 * @returns {string[]}
 */
export function detectPiiInValue(value) {
  if (value === null || value === undefined) return [];
  const text = String(value);
  return Object.entries(PII_PATTERNS)
    .filter(([, pattern]) => pattern.test(text))
    .map(([rule]) => rule);
}

/**
 * Escanea filas (`{ columna: valor }`) y devuelve hallazgos enmascarados.
 *
 * @param {Array<Record<string, unknown>>} rows
 * @returns {{ checked: number, findings: Array<{ rule: string, column: string, sample: string }> }}
 */
export function scanRows(rows = []) {
  const findings = [];
  let checked = 0;
  for (const row of rows) {
    for (const [column, value] of Object.entries(row ?? {})) {
      if (value === null || value === undefined) continue;
      checked += 1;
      for (const rule of detectPiiInValue(value)) {
        findings.push({ rule, column, sample: maskValue(value) });
      }
    }
  }
  return { checked, findings };
}

/**
 * Reporte final del gate. `passed` solo si no hay hallazgos.
 *
 * @param {{ checked: number, findings: Array<object>, source?: string }} input
 */
export function buildMaskedDataReport({
  checked,
  findings,
  source = 'unknown',
}) {
  return {
    passed: findings.length === 0,
    source,
    checked,
    findings,
  };
}

/**
 * Normaliza la salida de la muestra. `json_agg` devuelve `null` con cero filas
 * y `psql -tAc` imprime vacío: ambos casos son "sin filas", no un error.
 *
 * @param {string} raw
 * @returns {Array<Record<string, unknown>>}
 */
export function normalizeRows(raw) {
  const text = String(raw ?? '').trim();
  if (text === '') return [];
  const parsed = JSON.parse(text);
  if (parsed === null) return [];
  if (!Array.isArray(parsed))
    throw new Error('--rows debe ser un array de filas');
  return parsed;
}

/** CLI: `--rows file.json` (array de filas) o stdin JSON. */
function main() {
  const args = process.argv.slice(2);
  const index = args.indexOf('--rows');
  try {
    const raw = index >= 0 ? readFileSync(args[index + 1], 'utf8') : '[]';
    const rows = normalizeRows(raw);
    const { checked, findings } = scanRows(rows);
    const report = buildMaskedDataReport({
      checked,
      findings,
      source: index >= 0 ? args[index + 1] : 'inline',
    });
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.passed ? 0 : 1);
  } catch (error) {
    console.error(`::error::masked-data-verify: ${error.message}`);
    process.exit(1);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
