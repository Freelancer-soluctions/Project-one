// scripts/ci/validate-sbom.mjs
// Change ci-build-sbom-validation: valida que un SBOM (CycloneDX JSON) cumpla
// los elementos mínimos de la guía CISA 2026 (Minimum Elements for a SBOM).
//
// Uso: node scripts/ci/validate-sbom.mjs <sbom-file.json>
// Exit 0 si válido, exit 1 si inválido o si el archivo no existe/no parsea (fail-closed).
//
// Nota sobre el formato real de Trivy (>= 0.57, CycloneDX 1.6/1.7):
// - `metadata.tools` es un OBJETO `{ components: [{ name, ... }] }`, no un array
//   (el array es el formato legacy de CycloneDX <= 1.4). Se aceptan ambos.
// - Trivy NO emite `supplier` (ni metadata.supplier ni top-level): el elemento
//   "supplier name" de CISA 2021 no lo cubre la herramienta. Ver design.md D6.
// - Trivy añade entradas de tipo `application`/`container` para el sujeto del
//   BOM (p.ej. el `package-lock.json` escaneado) sin `version` ni `purl`.
//   Esas entradas se validan por `name`; `version`/`purl` se exigen solo a los
//   componentes de dependencia.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const NON_DEPENDENCY_TYPES = new Set(['application', 'container']);

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * Extrae las herramientas generadoras del SBOM en cualquiera de las dos formas
 * que define CycloneDX: array (<= 1.4) u objeto `{ components: [] }` (>= 1.5).
 * @param {unknown} tools
 * @returns {unknown[] | null} entradas de herramienta, o null si la forma es inválida
 */
export function extractToolEntries(tools) {
  if (Array.isArray(tools)) return tools;
  if (tools && typeof tools === 'object' && Array.isArray(tools.components)) {
    return tools.components;
  }
  return null;
}

/**
 * Valida un objeto SBOM (CycloneDX) contra los elementos mínimos CISA 2026.
 * @param {unknown} sbom - El objeto SBOM parseado.
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateSbom(sbom) {
  const errors = [];

  if (sbom === null || sbom === undefined) {
    return { valid: false, errors: ['SBOM is null or undefined'] };
  }

  if (typeof sbom !== 'object' || Array.isArray(sbom)) {
    return { valid: false, errors: ['SBOM is not a valid object'] };
  }

  // Required top-level fields
  if (!isNonEmptyString(sbom.serialNumber)) {
    errors.push('Missing required field: serialNumber');
  }
  if (
    sbom.version === undefined ||
    sbom.version === null ||
    sbom.version === ''
  ) {
    errors.push('Missing required field: version');
  }

  // metadata
  if (!sbom.metadata || typeof sbom.metadata !== 'object') {
    errors.push('Missing required field: metadata');
  } else {
    if (!isNonEmptyString(sbom.metadata.timestamp)) {
      errors.push('Missing required field: metadata.timestamp');
    }

    const tools = extractToolEntries(sbom.metadata.tools);
    if (!tools || tools.length === 0) {
      errors.push('Missing required field: metadata.tools');
    } else {
      const hasGeneratorName = tools.some(
        (t) => t && typeof t === 'object' && isNonEmptyString(t.name)
      );
      if (!hasGeneratorName) {
        errors.push(
          'Missing required field: metadata.tools[].name (generator name)'
        );
      }
    }
  }

  // components
  if (!Array.isArray(sbom.components)) {
    errors.push('Missing required field: components');
  } else if (sbom.components.length === 0) {
    errors.push('components array must not be empty');
  } else {
    sbom.components.forEach((comp, idx) => {
      if (!comp || typeof comp !== 'object') {
        errors.push(`Component ${idx} is not a valid object`);
        return;
      }
      if (!isNonEmptyString(comp.name)) {
        errors.push(`Component ${idx} missing required field: name`);
      }

      const isDependency = !NON_DEPENDENCY_TYPES.has(comp.type);
      if (!isDependency) return;

      if (
        comp.version === undefined ||
        comp.version === null ||
        comp.version === ''
      ) {
        errors.push(`Component ${idx} missing required field: version`);
      }
      if (!isNonEmptyString(comp.purl)) {
        errors.push(`Component ${idx} missing required field: purl`);
      }
    });
  }

  return { valid: errors.length === 0, errors };
}

function main() {
  const filePath = process.argv[2];

  if (!filePath) {
    console.error('Usage: node scripts/ci/validate-sbom.mjs <sbom-file.json>');
    process.exit(1);
  }

  let raw;
  try {
    raw = readFileSync(filePath, 'utf8');
  } catch (err) {
    console.error(`❌ Failed to read SBOM file: ${filePath}`);
    console.error(`   ${err.message}`);
    process.exit(1);
  }

  let sbom;
  try {
    sbom = JSON.parse(raw);
  } catch (err) {
    console.error(`❌ Failed to parse SBOM JSON: ${filePath}`);
    console.error(`   ${err.message}`);
    process.exit(1);
  }

  const result = validateSbom(sbom);

  if (result.valid) {
    console.log(
      `✅ SBOM validation OK: ${sbom.components.length} components, all CISA 2026 minimum elements present.`
    );
    process.exit(0);
  } else {
    console.error('❌ SBOM validation FAILED:');
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  process.exitCode = main();
}
