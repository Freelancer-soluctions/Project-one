# Proposal

## Why

El pipeline no valida el contenido de las imágenes Docker antes de publicarlas. No hay verificación de que archivos esperados (version.json) estén presentes ni de que archivos prohibidos (.git, .env, tests) estén ausentes. container-structure-test (CST) es la herramienta verificada que valida contenido/estructura de contenedores con driver tar (sin daemon Docker); el driver tar solo soporta file/metadata tests (`commandTests` requiere el driver docker). **Corrección (2026-12-03):** la premisa "CST está en modo mantenimiento" no se sostiene — el repo no está archivado y publicó v1.21.1/v1.22.0/v1.22.1 entre octubre y diciembre de 2025. La caja QUALITY del doc sí lista el control, pero sin marcarlo como bloqueante ni implementado.

## What Changes

- Crear job `artifact-content-validation` en build.yml (post-build, blocking), con driver tar.
- Config **estática** y versionada en `apps/server/cst-config.yaml` (se descartó el generator con SHA: las labels OCI las inyecta `metadata-action` en el job `image`, así que comprobarlas en una reconstrucción sería tautológico).
- Verificar archivos esperados (version.json) y ausentes (.git, .env, tests, node_modules).
- Verificar metadatos (labels, env, user).
- Cablear al nuevo agregador `build-quality-complete` (modo `build-quality` en `scripts/ci/stage-aggregator-verdict.mjs`).
- Actualizar doc para reflejar implementación y el estado real del binding (pendiente).

## Capabilities

### New Capabilities

- `artifact-content-validation`: Gate bloqueante en CI que valida el contenido de la imagen Docker (archivos esperados y ausentes, metadatos) usando container-structure-test con driver tar, sin daemon Docker.

### Modified Capabilities

(none)

## Impact

- Affected workflows: `.github/workflows/build.yml` (nuevo job `artifact-content-validation`).
- Affected scripts: `scripts/ci/stage-aggregator-verdict.mjs` (modo `build-quality`) y su test.
- Affected config: `apps/server/cst-config.yaml` (nuevo) · `mise.toml` + `mise.lock` (CST 1.22.1 pineado).
- Affected docs: `docs/ci-cd/ci-cd-pipeline-empresarial.md`.
- Affected infra: nuevo agregador `build-quality-complete` en build.yml.

## Non-goals

- No implementar Dockle (decisión tomada: solape con Trivy/Hadolint).
- No añadir commandTests (no soportan driver tar).
- No modificar el Dockerfile (solo validación).

## Riesgos

- Bajo: limitación del driver tar (sin `commandTests`) — se documenta; el fallback de Trivy config check queda fuera de scope.
- Bajo: exit codes verificados empíricamente (0 pass / 1 fail) con imágenes sintéticas en formato `docker save`.
- Medio: el job reconstruye la imagen para exportar el tar (build-push no puede pushear y exportar a la vez); mitigado con `cache-from` del scope `server-image`.
- Medio: sin binding al ruleset, el agregador se reporta pero no bloquea.

## Dependencias

- Depende de `ci-quality-build-time-box` (change de documentación).
- Depende de que exista una imagen Docker (ya hay: `apps/server:latest`).
- Independiente de otros changes CI/CD (excepto que crea el agregador `build-quality-complete` que otros changes usarán).
