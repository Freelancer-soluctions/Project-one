# Proposal: ci-stage5-candidate-registry

## Why

El transfer-package (tar + digest + SBOM + scan report) se transfiere como artifact de GitHub Actions con retención máxima de 90 días. Si el gate no corre en ese periodo, se pierde la trazabilidad. Además, el transfer-package de multi-GB no cabe en el plan Free (500MB storage compartido entre GHCR y artifacts). El candidate-registry resuelve ambos problemas: Stage 3 publica a un registry candidato (`sha-<short>`) y Stage 5 promueve por digest (`crane copy`), sin transferencia de tar.

## What Changes

- **Stage 3 publica a candidate** (tag `sha-<short>` en GHCR, sin tag estable). El job `image` mantiene `packages: write` solo para candidate.
- **Stage 5 `publish` hace `crane copy candidate@digest → ghcr.io/...:sha-<short>`** (promoción por digest a tag inmutable, cero reconstrucción). El tag `vX.Y.Z` lo crea UNICAMENTE el job `version` (Cambio 2).
- **Eliminar transfer-package de 90d como única vía** (mantener como backup de auditoría).
- **Rollback facilitado**: el tag `sha-<short>` nunca cambia → re-deploy de un digest anterior es trivial.

## Capabilities

### New Capabilities

- `stage5-candidate-registry`: Promoción candidato→producción por digest con `crane copy`.

### Modified Capabilities

- `ci-build-workflow`: El job `image` publica a candidate (`sha-<short>`) además de (o en vez de) exportar tar.
- `ci-stage5-publish-gate`: El job `publish` usa `crane copy` en vez de `crane push` desde tar.

## Impact

- Affected code: `.github/workflows/build.yml` (job `image`: push candidate tag), `.github/workflows/stage5-packaging.yml` (job `publish`: `crane copy`).
- No API, schema ni código de aplicación. Cambio de CI/CD puramente.
- Dependencias: Cambio 1 (`ci-stage5-publish-gate`) — necesita el push gated existente.

## Non-goals

- No se elimina el transfer-package completamente (se mantiene como backup de auditoría).
- No se cambia el escaneo ni el SBOM.
- No se migra a un registry externo.
