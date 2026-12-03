# Proposal

## Why

El job `trivy` de `build.yml` genera SARIF que se sube a GitHub Security tab y artifacts, pero no se adjunta como evidencia firmada a la attestation SLSA de la imagen. NIST 800-204D (DEPLOY-REQ-4) pide exigir al desplegar evidencia de un escaneo reciente. Trivy tiene formato de salida `cosign-vuln` que encaja con las atestaciones del Stage 5.

## What Changes

- Añadir step en el job `trivy` de `build.yml` (no en `image`) que genera evidencia de escaneo en formato atestable (`cosign-vuln`) usando la imagen ya escaneada por el job `trivy` (evita scan duplicado).
- Añadir step que ejecuta `cosign attest` con la evidencia generada, vinculándola al digest de la imagen (**solo en `push` a main/tags**: el commit sintético de `merge_group` puede ser eyectado, mismo criterio que `Attest build provenance`).
- Instalar cosign vía `sigstore/cosign-installer` pineado a SHA 40-char (patrón del repo, zizmor `unpinned-uses: hash-pin`) con `cosign-release` fijado.
- Añadir al job `trivy` lo que `cosign attest` necesita y no tenía: `packages: write` (publica en GHCR), `id-token: write` (keyless) y `docker/login-action` previo.
- El step falla (exit 1) si no se genera evidencia (blocking desde día uno).

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none)

## Impact

- Affected code: `.github/workflows/build.yml` (job `trivy`: permisos, login, 2 steps nuevos), `docs/CONTEXT-CICD.md` §29.1 y §29.4.
- No API, schema ni código de aplicación. Cambio de CI/CD puramente.

## Non-goals

- No se cambia la herramienta de escaneo (Trivy se mantiene).
- No se añade un job nuevo (steps dentro del job `trivy` existente).

## Riesgos

- Bajo: el formato `cosign-vuln` puede no ser compatible con todas las versiones de Trivy. Mitigación: pinear versión de Trivy (`v0.70.0`, la del job). Verificado localmente con Trivy 0.77: emite solo el predicate (`invocation`/`scanner`/`metadata`).
- Medio: `cosign attest` escribe en GHCR. Mitigación: `packages: write` + login solo en `push`; la atestación vive junto al digest y no altera la imagen.

## Dependencias

- Ninguna. Change independiente. Requiere que el job `trivy` ya escanee la imagen (ya implementado) y que el repo publique imágenes en GHCR (ya implementado). Permisos que hay que añadir al job `trivy`: `id-token: write` (keyless) y `packages: write` (publicar la atestación). `attestations: write` **no** hace falta: es para la API de attestations de GitHub, no para registro.
