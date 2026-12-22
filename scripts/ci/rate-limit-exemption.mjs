#!/usr/bin/env node

// ============================================================================
// rate-limit-exemption.mjs — política de exenciones de rate-limit bajo carga
// (change `ci-stage8-security-rate-limit-load`).
// ============================================================================
// Reglas (fail-closed):
//   - Exención SOLO por cabecera secreta (header), nunca por IP.
//   - SOLO en STAGING (scope-down); nunca en producción.
//   - Debe estar registrada en el manifiesto versionado
//     `docs/ci-cd/stage8-waf-scope-down-manifest.json` (cabecera + secretRef).
//   - El valor del secreto nunca se lee ni se registra aquí (solo su nombre).
//
// Uso CLI:
//   node scripts/ci/rate-limit-exemption.mjs \
//     --manifest docs/ci-cd/stage8-waf-scope-down-manifest.json \
//     --environment staging \
//     [--header X-Stage8-Scope-Down] [--secret-set true] \
//     [--ip 1.2.3.4] [--out rate-limit-exemption.json]
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ALLOWED_ENVIRONMENT = 'staging';
const IP_KEYS = ['ip', 'ipAddress', 'cidr', 'sourceIp', 'allowIp'];

/**
 * Valida el manifiesto de exenciones (todas las entradas deben cumplir).
 *
 * @param {object} manifest
 * @returns {{ok: boolean, errors: string[]}}
 */
export function validateManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== 'object') {
    return {
      ok: false,
      errors: ['manifiesto ausente o inválido (fail-closed)'],
    };
  }
  const exemptions = manifest.exemptions;
  if (!Array.isArray(exemptions)) {
    return { ok: false, errors: ['manifiesto.exemptions debe ser un array'] };
  }
  for (const exemption of exemptions) {
    if (!exemption || typeof exemption !== 'object') {
      errors.push('exención inválida en el manifiesto');
      continue;
    }
    const id = exemption.id ?? '(sin id)';
    if (exemption.environment !== ALLOWED_ENVIRONMENT) {
      errors.push(
        `exención ${id}: environment debe ser '${ALLOWED_ENVIRONMENT}' (nunca producción)`
      );
    }
    if (exemption.type !== 'header') {
      errors.push(
        `exención ${id}: type debe ser 'header' (solo cabecera secreta)`
      );
    }
    if (IP_KEYS.some((key) => key in exemption && exemption[key] != null)) {
      errors.push(`exención ${id}: exención por IP prohibida`);
    }
    if (!exemption.headerName) {
      errors.push(`exención ${id}: headerName obligatorio`);
    }
    if (!exemption.secretRef) {
      errors.push(`exención ${id}: secretRef obligatorio`);
    }
    if ('secret' in exemption || 'value' in exemption) {
      errors.push(
        `exención ${id}: el valor secreto no debe estar en el manifiesto`
      );
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Valida la configuración de exención de la corrida contra el manifiesto.
 *
 * @param {object} input
 * @param {object} input.manifest
 * @param {string} [input.environment]
 * @param {string} [input.header] cabecera configurada en la corrida
 * @param {boolean} [input.secretSet] si el secreto está configurado
 * @param {string} [input.ip] exención por IP (si viene, se rechaza)
 * @returns {{ok: boolean, errors: string[], exemption: object|null}}
 */
export function validateExemptionConfig({
  manifest,
  environment = '',
  header = '',
  secretSet = false,
  ip = '',
} = {}) {
  const manifestResult = validateManifest(manifest);
  const errors = [...manifestResult.errors];

  if (ip !== undefined && ip !== null && String(ip).trim() !== '') {
    errors.push('exención por IP prohibida: los runners no tienen IP estable');
  }
  if (environment !== '' && environment !== ALLOWED_ENVIRONMENT) {
    errors.push(
      `exención solo permitida en '${ALLOWED_ENVIRONMENT}' (recibido: '${environment}')`
    );
  }

  const name = String(header || '').trim();
  const registered = Array.isArray(manifest?.exemptions)
    ? manifest.exemptions.find(
        (item) =>
          item &&
          item.environment === ALLOWED_ENVIRONMENT &&
          item.type === 'header' &&
          item.headerName === name
      )
    : undefined;

  if (name) {
    if (environment !== ALLOWED_ENVIRONMENT) {
      errors.push(
        `cabecera de exención '${name}' solo permitida en '${ALLOWED_ENVIRONMENT}'`
      );
    }
    if (!secretSet) {
      errors.push(`cabecera de exención '${name}' sin secreto configurado`);
    }
    if (!registered) {
      errors.push(
        `cabecera de exención '${name}' no registrada en el manifiesto`
      );
    }
  } else if (secretSet) {
    errors.push('secreto de exención configurado sin cabecera registrada');
  }

  return {
    ok: errors.length === 0,
    errors,
    exemption: name && registered ? { headerName: name, environment } : null,
  };
}

export function loadManifest(filePath) {
  try {
    return JSON.parse(fs.readFileSync(path.resolve(filePath), 'utf8'));
  } catch (error) {
    throw new Error(
      `No se pudo leer el manifiesto: ${error instanceof Error ? error.message : String(error)}`
    );
  }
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
  if (!args.manifest) {
    console.error('✖ --manifest es obligatorio');
    return 2;
  }
  let manifest = null;
  try {
    manifest = loadManifest(args.manifest);
  } catch (error) {
    console.error(`✖ ${error.message}`);
    return 1;
  }
  const result = validateExemptionConfig({
    manifest,
    environment: args.environment ?? '',
    header: args.header ?? '',
    secretSet: String(args['secret-set'] ?? 'false') === 'true',
    ip: args.ip ?? '',
  });
  if (args.out) {
    const outPath = path.resolve(args.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(
      outPath,
      `${JSON.stringify({ version: 1, kind: 'stage8-rate-limit-exemption', ...result }, null, 2)}\n`
    );
  }
  if (!result.ok) {
    console.error('❌ Exención rechazada por política (fail-closed):');
    for (const error of result.errors) console.error(`   - ${error}`);
    return 1;
  }
  console.log(
    `✅ Exención OK: ${result.exemption ? result.exemption.headerName : 'sin exención'} (${ALLOWED_ENVIRONMENT})`
  );
  return 0;
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exit(runCli(process.argv.slice(2)));
}
