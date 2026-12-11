## 1. Documentación

- [x] 1.1 Verificar que el job `image-boot-smoke` existe en `ci.yml` y está cableado en
      `postbuild-tests-complete` (verificar con `grep -n "image-boot-smoke:" .github/workflows/ci.yml`).
- [x] 1.2 Documentar el contrato en `docs/ci-cd/` (activación Opción B, sin polling, sin trigger-divergence).
- [x] 1.3 Documentar la aceptación de `/health` 503 (DB sin esquema).

## 2. Verificación

- [x] 2.1 Verificar que el job consume `transfer-package` (tar → `docker load`) del mismo run.
- [x] 2.2 Verificar que el skip está autorizado si no hay cambios server/shared.

## 3. Actualización de la guía §23.3

- [x] 3.1 Actualizar la guía §23.3 Stage 4 para incluir el image boot smoke como PRIMER gate (ya anotado en la caja).

## 4. Verificación

- [x] 4.1 `openspec validate ci-image-boot-smoke --strict`.
- [x] 4.2 `npm run test:scripts` (skip-authorization de `image-boot-smoke` + presupuesto de polling).
