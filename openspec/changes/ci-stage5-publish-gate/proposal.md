# Proposal: ci-stage5-publish-gate

## Why

Stage 5 PACKAGING no tiene un mecanismo bloqueante para publicar la imagen en GHCR. Actualmente Stage 3 (`build.yml`) publica directamente en GHCR durante el build (job `image`, `packages: write`), lo que significa que la imagen se publica **antes** de que el digest-gate (Stage 5/SECURITY) la verifique. Esto rompe el principio de "build-once, promote-by-digest" y permite que una imagen no verificada llegue al registry.

El digest-gate (`transfer-gate` en `deploy.yml`) ya está implementado pero el workflow está `disabled_manually` y el gate no es required check en el ruleset de main. Sin habilitarlo, el gate es advisory, no bloqueante.

## What Changes

- **Eliminar** `packages: write` del job `image` en `build.yml` (o mantenerlo solo para candidate tag `sha-<short>` en Cambio 4). Stage 3 deja de publicar en GHCR.
- **Añadir job `publish`** en el workflow de Stage 5 con `needs: [transfer-gate]` (o `stage5-security-complete`), usando `crane push` o `docker load` + push. El job publica el tar del transfer-package por digest en GHCR.
- **Verificación post-push**: `crane digest` del tag publicado == `indexDigest` del transfer-package. Si difiere → fail-closed.
- **Re-habilitar `deploy.yml`** o extraer `transfer-gate` a un workflow activo (no `disabled_manually`).
- **Añadir `artifact-complete` como required check** en el ruleset de main (vía `scripts/ci/ruleset-add-check.mjs`).
- **Añadir jobs individuales** siguiendo la convención de nombres del repo: `publish`, `digest-gate`, `attest`, `self-check`, con agregadores `stage5-packaging-complete`, `stage5-security-complete`, `artifact-complete`.
- **Tests**: negative case (gate falla → no hay push, no hay tag, no hay alias).

## Capabilities

### New Capabilities

- `stage5-publish-gated`: Publicación a GHCR gated por digest-gate, con verificación post-push y agregadores por sub-stage.

### Modified Capabilities

- `ci-build-workflow`: El job `image` pierde `packages: write` (o lo mantiene solo para candidate). El push se mueve a Stage 5.
- `ci-deploy-pipeline`: `deploy.yml` se re-habilita o el gate se extrae a workflow activo.

## Impact

- Affected code: `.github/workflows/build.yml` (job `image`: quitar `packages: write`), `.github/workflows/deploy.yml` (re-habilitar, añadir job `publish`), `scripts/ci/ruleset-add-check.mjs` (añadir `Stage 5 Complete` como required).
- No API, schema ni código de aplicación. Cambio de CI/CD puramente.
- Dependencias: Cambio 4 (ci-stage5-candidate-registry) -- el publish usa candidate tag `sha-<short>` como fuente. Stage 3 debe publicar candidate ANTES de que Stage 5 publique por digest. Si no se implementa Cambio 4, Stage 5 publica desde el transfer-package (tar) directamente.

## Non-goals

- No se implementa versionado (Cambio 2).
- No se implementa inmutabilidad de tags (Cambio 3).
- No se implementa candidate-registry (Cambio 4).
- No se cambia el escaneo ni el SBOM (changes existentes).
