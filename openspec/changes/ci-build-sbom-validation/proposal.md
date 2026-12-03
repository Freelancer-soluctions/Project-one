# Proposal

## Why

La validación actual del SBOM se queda en "no vacío": `generate-security-digest.mjs` solo verifica que `sbom.components` existe y cuenta componentes/licencias. No valida campos mínimos (hashes de componentes, licencias, nombre de la herramienta generadora, contexto de generación, firma digital) según la guía CISA 2026 (Minimum Elements for a SBOM). Sin esta validación, un SBOM incompleto o malformado pasaría desapercibido, socavando la trazabilidad de supply chain.

## What Changes

- Añadir un step de validación de SBOM en el job `image` de `build.yml` (post-build, antes de la attestation) que verifique los campos mínimos CISA 2026: `serialNumber`, `version`, `purl` por componente de dependencia, nombre de la herramienta generadora (`metadata.tools`, array u objeto `{components}`), contexto de generación (`metadata.timestamp`). `supplier` se descarta como requerido (Trivy no lo emite; ver design D6). La firma digital se verifica por separado vía attestation SLSA L2 (ver design D3 ADR).
- El step falla (exit 1) si falta cualquiera de los campos requeridos (blocking desde día uno, sin fase advisory).
- Documentar la decisión en `docs/CONTEXT-CICD.md` §29 (ya creado con la descripción del gap).

## Capabilities

### New Capabilities

(none — no spec-level behavior changes; pure CI/CD tooling)

### Modified Capabilities

(none)

## Impact

- Affected code: `.github/workflows/build.yml` (job `image`, nuevo step de validación SBOM), `scripts/ci/validate-sbom.mjs` (nuevo script), `docs/CONTEXT-CICD.md` §29.
- No API, schema ni código de aplicación afectado. Cambio de CI/CD puramente.
- Comportamiento esperado: el pipeline falla si el SBOM no cumple los elementos mínimos CISA 2026.

## Non-goals

- No se cambia la herramienta de generación de SBOM (Syft/Trivy se mantienen).
- No se añade un job nuevo (el step va dentro del job `image` existente, igual que el patrón de `ci-build-registry-integrity`).
- No se valida el contenido semántico del SBOM (solo presencia de campos).

## Riesgos

- Bajo: la validación puede dar falsos positivos si la guía CISA añade campos nuevos. Mitigación: la lista de campos requeridos se versiona en el script y se actualiza con PR.
- Bajo: el SBOM generado por Trivy (CycloneDX 1.7) no incluye todos los campos CISA. Mitigación: si falta un campo, el pipeline falla y se ajusta la validación o la generación (así se detectó el cambio de forma de `metadata.tools` y la ausencia de `supplier`).

## Dependencias

- Ninguna. Change independiente. Requiere que el job `image` de `build.yml` ya genere SBOM (`sbom: true`, ya implementado).
