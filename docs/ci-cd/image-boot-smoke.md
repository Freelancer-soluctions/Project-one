# Image Boot Smoke — primer gate del Stage 4

> Contrato del job `image-boot-smoke` de `.github/workflows/ci.yml`, fijado por el change
> `ci-image-boot-smoke`. El job ya existía; este documento fija su comportamiento para evitar drift.

## 1. Qué verifica

Que el `transfer-package` del Stage 3 (el tar que el Stage 5 promueve) **sea ejecutable** en un contenedor limpio:
carga la imagen, arranca el proceso y responde a un health probe. No valida el esquema de la base de datos ni el
contrato de la API: eso lo hacen los gates posteriores de Stage 4 (Schemathesis, E2E, etc.).

## 2. Activación Opción B (sin polling)

```yaml
image-boot-smoke:
  needs: [repo-discovery, build]
  if: needs.repo-discovery.outputs.server == 'true' || needs.repo-discovery.outputs.shared == 'true'
```

- `build` es el workflow reusable `build.yml` (`workflow_call`) dentro del **mismo run**. El artifact se descarga con
  `actions/download-artifact` del mismo run.
- **Sin polling** al run de Build y **sin trigger-divergence**: no hay `workflow_run`, ni espera cross-workflow, ni
  presupuesto de polling que medir.
- `repo-discovery` va como dependencia directa porque el contexto `needs` solo expone dependencias directas.

## 3. Mecánica

1. Descarga el artifact `transfer-package` a `$RUNNER_TEMP/transfer`.
2. `docker load -i .../server-image.tar` y `docker tag` con el SHA del commit. **Sin rebuild ni re-pull.**
3. Arranca el contenedor con `--network host` contra:
   - **Postgres** (`postgres:16-alpine`) — sin migraciones, el esquema puede estar vacío.
   - **Floci** (`floci/floci:1.5.31`) — emulación S3 para el boot del stack.
4. Espera `/health` aceptando **200** (sano) y **503** (vivo con DB degradada). Cualquier otro código o timeout de 60 s
   falla el job.
5. En fallo, vuelca `docker logs`; siempre recolecta logs como evidencia y hace cleanup del contenedor.

## 4. Por qué `/health` 503 se acepta

El objetivo es el **boot del artefacto**: que el binario cargue, resuelva configuración y levante el servidor. Sin
migraciones la DB no tiene esquema y `/health` responde 503, igual que en el job `validate` de `build.yml`. Migrar aquí
duplicaría el gate de migraciones y acoplaría el smoke test al esquema, no al artefacto. Los gates que necesitan
esquema (Schemathesis/E2E) migran y siembran en sus propios jobs.

## 5. Skip autorizado

Si `repo-discovery` indica que **no** cambiaron `server` ni `shared`, el job se salta. El agregador
`postbuild-tests-complete` autoriza ese skip vía `scripts/ci/stage-aggregator-verdict.mjs` (mapa job→área `server`),
probado en `stage-aggregator-verdict.test.mjs`. Un skip cuando sí hubo cambios server/shared es un fallo del stage
(fail-closed).

El job está en `needs` de `postbuild-tests-complete`, así que su resultado (o skip autorizado) tiñe el veredicto del
Stage 4 y, transitivamente, `CI Complete`.

## 6. Evidencia

- `evidence-image-boot-smoke-<run_id>` con `if: always()` y retención de 30 días (≤400).
- Contenido: `image-boot-smoke.log` (logs del contenedor, recolectados **antes** del cleanup). No hay JUnit porque el
  gate no ejecuta tests.
- Ver [`docs/quality/test-evidence-convention.md`](../quality/test-evidence-convention.md).

## 7. Invariantes (no romper)

- **No rebuild**: reconstruir la imagen rompería la trazabilidad del digest escaneado.
- **No re-pull**: se usa el tar del mismo run, no una imagen de registry.
- **No migraciones** en este job: 503 es un resultado válido.
- **No polling / workflow_run**: la dependencia es `needs`.
- **Path-scope `server|shared`** y skip autorizado solo cuando el área no cambió.

## 8. Verificación

- Job y wiring: `grep -n "image-boot-smoke" .github/workflows/ci.yml`.
- Autorización del skip: `npm run test:scripts` (caso `image-boot-smoke` en `stage-aggregator-verdict.test.mjs`).
- Ejecución real: requiere un run de CI que toque `apps/server/**` o `shared`; no se puede reproducir el workflow
  reusable completo en local.

## 9. Rollback

Sin cambios de aplicación. Cualquier cambio en este gate se revierte con el commit correspondiente; si se modificó el
contrato, actualizar este documento en el mismo PR (mitigación de drift).
