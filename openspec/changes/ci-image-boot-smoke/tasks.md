## 1. Documentación

- [x] 1.1 Verificar que el job `image-boot-smoke` existe en `ci.yml` (línea 3821) y está cableado en
      `postbuild-tests-complete` (línea 4559).
- [x] 1.2 Documentar el contrato en `docs/ci-cd/` (activación Opción B, sin polling, sin trigger-divergence).
- [x] 1.3 Documentar la aceptación de `/health` 503 (DB sin esquema).

## 2. Verificación

- [x] 2.1 Verificar que el job consume `transfer-package` (tar → `docker load`) del mismo run.
- [x] 2.2 Verificar que el skip está autorizado si no hay cambios server/shared.

## 3. Documentación

- [x] 3.1 Actualizar la guía §23.3 Stage 4 para incluir el image boot smoke como PRIMER gate (ya anotado en la caja).
