# Proposal

## Why

No existe un agregador estricto para los controles de seguridad de build (Stage 3 SECURITY). El job `build-complete` (build.yml:735, name `Build Complete`) agrega los substages (build-substage-complete, build-security-complete, build-quality-complete), pero `build-security-complete` no existía. Sin él, un fallo en el escaneo de imagen o en la validación de SBOM no bloquea el Stage 4.

Nota: `build-complete` en `ci.yml:4145` es un agregador distinto (compile jobs: `client-build`, `server-build`). Ambos se llaman `Build Complete` (nombre congelado). No confundir.

## What Changes

- Crear un job `build-security-complete` en `build.yml` como agregador estricto (fail on `failure`/`cancelled`/`skipped` no autorizado) que agregue todos los controles de seguridad de build.
- `build-complete` (build.yml) ya contiene `build-security-complete` en sus `needs` (build.yml:736-739). Si `build-security-complete` falla → `build-complete` falla → Stage 4 bloqueado.
- Vincular `Build Security Complete` como required check independiente del ruleset 21227644 (task 1.4) para enforcement a nivel de merge.
- Documentar en `docs/CONTEXT-CICD.md` §29.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

(none)

## Impact

- Affected code: `.github/workflows/build.yml` (job `build-security-complete` + agregador `build-complete`), `docs/CONTEXT-CICD.md` §29.
- No API, schema ni código de aplicación. Cambio de CI/CD puramente.

## Non-goals

- No se modifica `prebuild-security-complete` (agregador pre-build en `ci.yml:4169`, Stage 2).
- No se añaden nuevos controles de seguridad (solo el agregador).

## Riesgos

- Bajo: el agregador puede bloquear el pipeline si un control falla. Es el comportamiento deseado.
- Bajo: nombre duplicado `Build Complete` (ci.yml vs build.yml). Mitigación: renombrar el de build.yml a `Build Complete (build.yml)`.

## Dependencias

- Ninguna. Change independiente. Requiere que los controles de seguridad de build ya existan (Trivy, SBOM, etc.).
