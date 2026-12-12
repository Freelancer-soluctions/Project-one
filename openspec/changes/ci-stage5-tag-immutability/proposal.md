# Proposal: ci-stage5-tag-immutability

## Why

GHCR no soporta inmutabilidad de tags nativamente (feature request abierto desde 2025, sin respuesta de GitHub). Sin protección, un tag `v1.2.3` puede mutar silenciosamente a otro digest (por error, por atacante con permisos, o por re-push). El gate digest-gate ya garantiza que lo publicado es lo escaneado, pero no impide mutación post-publicación.

## What Changes

- **Ruleset `target: tag`** con patrón `v*.*.*`: restrict creations, restrict updates, restrict deletions. Bypass = solo el release actor (GitHub App bot).
- **Step post-push** en el job `publish`: `crane digest` del tag publicado vs `indexDigest` esperado → fail si difiere (fail-closed).
- **Script de drift detection** programado (cron diario): itera todos los tags `v*.*.*`, compara digest actual vs digest registrado en el transfer-package, alerta si hay drift.
- **Documentar known-limitation**: GHCR no tiene inmutabilidad nativa; la detección de drift es la defensa secundaria.

## Capabilities

### New Capabilities

- `stage5-tag-immutability`: Inmutabilidad de tags vía ruleset + verificación post-push + drift detection.

### Modified Capabilities

- `ci-ruleset-management`: Añadir ruleset `target: tag` con patrón `v*.*.*`.

## Impact

- Affected code: `.github/workflows/stage5-packaging.yml` (step post-push), `scripts/ci/drift-detection.mjs` (nuevo), ruleset (vía API).
- No API, schema ni código de aplicación. Cambio de CI/CD puramente.
- Dependencias: Cambio 1 (`ci-stage5-publish-gate`) — necesita el push gated existente.

## Non-goals

- No se migra a un registry con inmutabilidad nativa (GitLab, Artifactory).
- No se implementa candidate-registry (Cambio 4).
- No se cambia el escaneo ni el SBOM.
