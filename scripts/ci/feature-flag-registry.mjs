#!/usr/bin/env node

// ============================================================================
// feature-flag-registry.mjs — validador del registro de feature flags
// (change `cd-stage6-feature-flags-init`, tasks 6.2/7.x)
// ============================================================================
// `config/feature-flags.registry.json` es la SSOT de los flags del producto. Un
// flag que no está en el registro no existe: la app evalúa cualquier nombre
// desconocido como OFF. Este script corre en CI (job `feature-flags-guard`) y
// falla si el registro no cumple el contrato:
//
//   - nombre `FEATURE_<NAME>` (MAYÚSCULAS, dígitos y `_`);
//   - `type` ∈ release | experiment | ops | permission;
//   - `owner` y `description` no vacíos;
//   - `createdAt` ISO (YYYY-MM-DD) no futuro;
//   - `expiresAt` null o ISO >= `createdAt`;
//   - sin nombres duplicados;
//   - sin flags release/experiment de más de `--fail-days` (60) días: un flag
//     viejo es deuda que nadie limpia. A partir de `--warn-days` (30) solo
//     avisa. `ops`/`permission` son permanentes por diseño y no expiran.
//
// Los flags llegan apagados por defecto: el registro no declara valores, solo
// el contrato de ciclo de vida. El snapshot por entorno (``FEATURE_FLAGS`` en
// el server, ``VITE_FEATURE_FLAGS`` en el cliente) es el que enciende flags y
// vive fuera del repo.
//
// Uso:
//   node scripts/ci/feature-flag-registry.mjs [--file <path>] [--now <ISO>]
//     [--warn-days 30] [--fail-days 60]
//
// Exit: 0 sin errores (puede haber warnings), 1 con errores o fichero ilegible.
// ============================================================================

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT_FILE = 'config/feature-flags.registry.json';
const DEFAULT_WARN_DAYS = 30;
const DEFAULT_FAIL_DAYS = 60;
const FLAG_NAME = /^FEATURE_[A-Z0-9_]+$/;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const FLAG_TYPES = new Set(['release', 'experiment', 'ops', 'permission']);
const EXPIRING_TYPES = new Set(['release', 'experiment']);
const FALLBACK_MODES = new Set([
  'fail-closed',
  'fail-open',
  'cached-last-known-good',
]);
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function parseDateOnly(value) {
  return new Date(`${value}T00:00:00.000Z`);
}

function isIsoDateOnly(value) {
  return (
    typeof value === 'string' &&
    DATE_ONLY.test(value) &&
    !Number.isNaN(parseDateOnly(value).getTime())
  );
}

function nonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function daysBetween(from, to) {
  return Math.floor((to.getTime() - from.getTime()) / MS_PER_DAY);
}

/**
 * Valida el registro y devuelve el veredicto sin efectos de I/O.
 *
 * @param {unknown} registry
 * @param {{ now: Date, warnDays?: number, failDays?: number }} options
 * @returns {{ errors: string[], warnings: string[] }}
 */
export function validateRegistry(registry, options) {
  const now = options.now;
  const warnDays = options.warnDays ?? DEFAULT_WARN_DAYS;
  const failDays = options.failDays ?? DEFAULT_FAIL_DAYS;
  /** @type {string[]} */
  const errors = [];
  /** @type {string[]} */
  const warnings = [];

  if (
    registry === null ||
    typeof registry !== 'object' ||
    Array.isArray(registry)
  ) {
    return {
      errors: ['el registro debe ser un objeto JSON con `flags`'],
      warnings,
    };
  }
  const flags = /** @type {{ flags?: unknown }} */ (registry).flags;
  if (!Array.isArray(flags)) {
    return { errors: ['`flags` debe ser un array'], warnings };
  }

  const seen = new Set();
  flags.forEach((raw, index) => {
    const where = `flags[${index}]`;
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push(`${where}: cada flag debe ser un objeto`);
      return;
    }
    const flag = /** @type {Record<string, unknown>} */ (raw);

    if (typeof flag['name'] !== 'string' || !FLAG_NAME.test(flag['name'])) {
      errors.push(
        `${where}: \`name\` debe cumplir FEATURE_<NAME> en MAYÚSCULAS (recibido: ${JSON.stringify(flag['name'])})`
      );
    } else if (seen.has(flag['name'])) {
      errors.push(`${where}: nombre duplicado ${flag['name']}`);
    } else {
      seen.add(flag['name']);
    }

    if (!FLAG_TYPES.has(String(flag['type']))) {
      errors.push(
        `${where}: \`type\` debe ser release|experiment|ops|permission (recibido: ${JSON.stringify(flag['type'])})`
      );
    }
    if (!nonEmptyString(flag['owner'])) {
      errors.push(`${where}: \`owner\` es obligatorio`);
    }
    if (!nonEmptyString(flag['description'])) {
      errors.push(`${where}: \`description\` es obligatoria`);
    }

    // Stage 11 (ADR-002): fallback explicito por flag. Por defecto
    // fail-closed; un flag critico DEBE declarar fail-open o
    // cached-last-known-good y quedar documentado en el registro.
    if (
      flag['critical'] !== undefined &&
      typeof flag['critical'] !== 'boolean'
    ) {
      errors.push(`${where}: \`critical\` debe ser booleano`);
    }
    const fallback = flag['fallback'];
    if (fallback !== undefined && fallback !== null) {
      if (!FALLBACK_MODES.has(String(fallback))) {
        errors.push(
          `${where}: \`fallback\` debe ser fail-closed|fail-open|cached-last-known-good (recibido: ${JSON.stringify(fallback)})`
        );
      }
    }
    if (flag['critical'] === true) {
      if (fallback !== 'fail-open' && fallback !== 'cached-last-known-good') {
        errors.push(
          `${where}: un flag critico debe declarar \`fallback\` fail-open o cached-last-known-good (ADR-002)`
        );
      }
    }

    const createdAt = flag['createdAt'];
    if (!isIsoDateOnly(createdAt)) {
      errors.push(`${where}: \`createdAt\` debe ser una fecha ISO YYYY-MM-DD`);
      return;
    }
    const created = parseDateOnly(createdAt);
    if (created.getTime() > now.getTime()) {
      errors.push(`${where}: \`createdAt\` (${createdAt}) está en el futuro`);
      return;
    }

    const expiresAt = flag['expiresAt'];
    if (expiresAt !== null && expiresAt !== undefined) {
      if (!isIsoDateOnly(expiresAt)) {
        errors.push(
          `${where}: \`expiresAt\` debe ser null o una fecha ISO YYYY-MM-DD`
        );
      } else if (parseDateOnly(expiresAt).getTime() < created.getTime()) {
        errors.push(
          `${where}: \`expiresAt\` (${expiresAt}) es anterior a \`createdAt\` (${createdAt})`
        );
      }
    }

    if (!EXPIRING_TYPES.has(String(flag['type']))) return;
    const age = daysBetween(created, now);
    if (age > failDays) {
      errors.push(
        `${where}: ${flag['name']} lleva ${age} días sin limpiarse (>${failDays}); elimínalo o recategorízalo como ops`
      );
    } else if (age > warnDays) {
      warnings.push(
        `${where}: ${flag['name']} lleva ${age} días vivo (>${warnDays}); planifica su limpieza`
      );
    }
  });

  return { errors, warnings };
}

/**
 * @param {string[]} argv
 * @returns {{ file: string, now: Date, warnDays: number, failDays: number }}
 */
export function parseArgs(argv) {
  const options = {
    file: DEFAULT_FILE,
    now: new Date(),
    warnDays: DEFAULT_WARN_DAYS,
    failDays: DEFAULT_FAIL_DAYS,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    switch (arg) {
      case '--file':
        if (!next) throw new Error('--file requiere un valor');
        options.file = next;
        i += 1;
        break;
      case '--now':
        if (!next || Number.isNaN(Date.parse(next)))
          throw new Error('--now requiere una fecha válida');
        options.now = new Date(next);
        i += 1;
        break;
      case '--warn-days':
        if (!next || !Number.isInteger(Number(next)))
          throw new Error('--warn-days requiere un entero');
        options.warnDays = Number(next);
        i += 1;
        break;
      case '--fail-days':
        if (!next || !Number.isInteger(Number(next)))
          throw new Error('--fail-days requiere un entero');
        options.failDays = Number(next);
        i += 1;
        break;
      default:
        throw new Error(`argumento desconocido: ${arg}`);
    }
  }
  if (options.failDays < options.warnDays) {
    throw new Error('--fail-days no puede ser menor que --warn-days');
  }
  return options;
}

function main(argv) {
  const options = parseArgs(argv);
  let registry;
  try {
    registry = JSON.parse(readFileSync(path.resolve(options.file), 'utf8'));
  } catch (error) {
    console.error(
      `::error::No se pudo leer ${options.file}: ${error instanceof Error ? error.message : String(error)}`
    );
    return 1;
  }

  const verdict = validateRegistry(registry, options);
  for (const warning of verdict.warnings) console.warn(`::warning::${warning}`);
  for (const error of verdict.errors) console.error(`::error::${error}`);

  const count = Array.isArray(registry?.flags) ? registry.flags.length : 0;
  if (verdict.errors.length > 0) {
    console.error(
      `❌ Feature flag registry: ${verdict.errors.length} error(es) en ${count} flag(s).`
    );
    return 1;
  }
  console.log(
    `✅ Feature flag registry: ${count} flag(s), ${verdict.warnings.length} warning(s).`
  );
  return 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(
      `::error::${error instanceof Error ? error.message : String(error)}`
    );
    process.exitCode = 1;
  }
}
