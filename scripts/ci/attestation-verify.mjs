#!/usr/bin/env node

// ============================================================================
// attestation-verify.mjs — verificación de attestations de Stage 5 (change
// `cd-stage6-governance-attestation-verify`, G1)
// ============================================================================
// Stage 5 publica attestations de provenance y SBOM (SPDX + CycloneDX) para
// el digest desplegado. Antes del apply de DEPLOY, el gate G1 re-verifica que
// TODAS las attestations existen y son válidas para ese digest:
//   1. provenance (default, sin --predicate-type)
//   2. SBOM SPDX ( --predicate-type https://spdx.dev/Document/v2.3 )
//   3. SBOM CycloneDX ( --predicate-type https://cyclonedx.org/bom/v1 )
//
// Fail-closed: si falta una attestation o su verificación falla, el gate
// falla. Ninguna attestation se considera "opcional".
//
// Contrato de entrada (--verifications <file>): JSON con un array de objetos,
// uno por ejecución de `gh attestation verify`:
//   [
//     { "predicateType": null, "conclusion": "success", "signerWorkflow": "...", ... },
//     { "predicateType": "https://spdx.dev/Document/v2.3", "conclusion": "success", ... },
//     { "predicateType": "https://cyclonedx.org/bom/v1", "conclusion": "success", ... }
//   ]
// `conclusion` ∈ { "success", "failure", "neutral", ... } (valores de GitHub
// Checks). Ausencia de una entrada = attestation no encontrada = fail-closed.
//
// Salida: exit 0 si todas las attestations requeridas pasan; exit 1 si falta
// alguna o falló alguna.
// ============================================================================

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Attestations requeridas (una por tipo de predicado). */
export const REQUIRED_ATTESTATIONS = [
  { name: 'provenance', predicateType: null },
  { name: 'sbom-spdx', predicateType: 'https://spdx.dev/Document/v2.3' },
  { name: 'sbom-cyclonedx', predicateType: 'https://cyclonedx.org/bom/v1' },
];

/**
 * Evalúa el payload de verificaciones de attestation.
 *
 * @param {{ verifications?: Array<{ predicateType?: string|null, conclusion?: string, status?: string }>, required?: typeof REQUIRED_ATTESTATIONS }} input
 * @returns {{ ok: boolean, missing: string[], failed: string[] }}
 */
export function evaluateAttestationVerify({
  verifications = [],
  required = REQUIRED_ATTESTATIONS,
} = {}) {
  const list = Array.isArray(verifications) ? verifications : [];
  const missing = [];
  const failed = [];

  for (const req of required) {
    const match = list.find(
      (v) => (v?.predicateType ?? null) === (req.predicateType ?? null)
    );
    if (!match) {
      // Attestation no encontrada → fail-closed (no es "skip").
      missing.push(req.name);
      continue;
    }
    if (match.conclusion !== 'success') {
      failed.push(
        `${req.name}: ${match.status ?? '?'}/${match.conclusion ?? 'unknown'}`
      );
    }
  }

  return {
    ok: missing.length === 0 && failed.length === 0,
    missing,
    failed,
  };
}

/** Extrae el array de verificaciones del payload (o acepta un array directo). */
export function normalizeVerifications(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.verifications)) return payload.verifications;
  throw new Error('payload sin verifications');
}

function main() {
  const idx = process.argv.indexOf('--verifications');
  if (idx < 0) {
    console.error(
      'Usage: node scripts/ci/attestation-verify.mjs --verifications <file>'
    );
    process.exit(1);
  }
  try {
    const payload = JSON.parse(readFileSync(process.argv[idx + 1], 'utf8'));
    const result = evaluateAttestationVerify({
      verifications: normalizeVerifications(payload),
    });
    if (!result.ok) {
      for (const name of result.missing) {
        console.error(`::error::attestation no encontrada: ${name}`);
      }
      for (const name of result.failed) {
        console.error(`::error::attestation no verde: ${name}`);
      }
      process.exit(1);
    }
    console.log(
      '✅ Attestations verificadas (provenance + SBOM SPDX + SBOM CycloneDX)'
    );
  } catch (error) {
    console.error(`::error::attestation-verify: ${error.message}`);
    process.exit(1);
  }
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  main();
}
