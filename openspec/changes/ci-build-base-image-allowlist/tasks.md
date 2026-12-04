# Tasks

## 1. Implementación

- [x] 1.1 Crear `.github/approved-base-images.json` con la imagen base actual (`node:22-alpine@sha256:1314fb30...`, owner devops-team, fecha 2026-12-01)
- [x] 1.2 Crear `scripts/ci/validate-base-image.mjs` (extrae la primera `FROM` con regex `^FROM\s+(\S+)`, verifica imagen+digest contra la lista, fail-closed) + `scripts/ci/validate-base-image.test.mjs` (22 tests, incluye CLI fail-closed)
- [x] 1.3 Añadir step `Verify base image is in the approved allowlist` en `config-drift` de `ci.yml` que ejecuta el script (fail-closed si la lista falta, la base no está o el digest cambió). Error message indica actualizar AMBOS `.github/config-baseline.json` y `.github/approved-base-images.json`
- [x] 1.4 Ejecutar `actionlint` sobre `ci.yml` y confirmar que pasa

## 2. Verificación

- [x] 2.1 Ejecutar el job `config-drift` en un PR de prueba y confirmar que pasa con la base actual
- [x] 2.2 Ejecutar `openspec validate ci-build-base-image-allowlist` y confirmar que pasa
