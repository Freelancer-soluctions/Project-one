## Why

La guía §23.3 Stage 4 (POST-BUILD INTEGRATE) lista como **primer gate que consume el artifact del Stage 3** el "Image Boot Smoke (artifact smoke
test)": descarga `transfer-package` del run de Build del mismo commit, `docker load` (sin rebuild ni re-pull) y arranca el
contenedor contra Postgres/Floci; verifica que el tar que Stage 5 promueve es ejecutable. `/health` 503 (DB sin esquema)
se acepta — el objetivo es el boot del artefacto, no el esquema. El job `image-boot-smoke` ya existe en `ci.yml`
(ya existe en `ci.yml`) y está cableado en `postbuild-tests-complete`, pero **no existe un OpenSpec change que lo
documente** ni fije su contrato (activación Opción B: `needs: [repo-discovery, build]` donde build es reusable workflow).

## What Changes

- **Documentar el job `image-boot-smoke`** como change OpenSpec, fijando su contrato: descarga `transfer-package` del run
  de Build del mismo commit, `docker load` sin rebuild/re-pull, arranque del contenedor contra Postgres/Floci, aceptación
  de `/health` 503 (DB sin esquema), activación Opción B (`needs: [repo-discovery, build]` donde build es reusable
  workflow `build.yml` vía `workflow_call`).
- **Sin polling, sin trigger-divergence**: el artifact se descarga del mismo run con `actions/download-artifact`. El skip
  está autorizado si no hay cambios server/shared.
- **Industry reference**: "image/container smoke test" o "artifact smoke test" (GitLab: `docker_test` en stage
  containerization). "Never make a job wait on another job by polling — use workflow_run or needs."
  (rob-knight.com, GitHub Actions OSS reference).
- **BREAKING**: No aplica — es documentación de un job ya implementado; no cambia contratos de API ni flujos de la app.

## Capabilities

### New Capabilities

- `ci-image-boot-smoke`: Documenta el contrato del job `image-boot-smoke` (artifact smoke test) como PRIMER gate de
  Stage 4: descarga transfer-package, docker load sin rebuild, arranque contra Postgres/Floci, /health 503 aceptado,
  activación Opción B, skip autorizado si no hay cambios server/shared.

### Modified Capabilities

- Ninguna: el job ya existe en `ci.yml`; este change fija su contrato y documenta la mecánica.

## Impact

- **`ci.yml`**: el job `image-boot-smoke` ya existe y está cableado en `postbuild-tests-complete`. (Verificar con `grep -n "image-boot-smoke:" .github/workflows/ci.yml`.)
  Este change no modifica CI; solo documenta.
- **Docs**: referencia en `docs/ci-cd/ci-cd-pipeline-empresarial.md` (§23.3, Stage 4, primer gate).
- **No afecta**: producción, staging, ni flujos de la aplicación.

## Non-goals

- No modifica el job `image-boot-smoke` (ya implementado).
- No añade Schemathesis, E2E, visual regression ni a11y (changes separados).
- No toca las cajas SECURITY/QUALITY del Stage 4.

## Riesgos

- **Drift**: si el job cambia sin actualizar este change, la documentación queda desactualizada. Mitigación: revisión de PR.

## Dependencias

- Depende de `ci-build-transfer-package` (transfer-package como artifact).
- Depende de Stage 3 (build del mismo commit).
- No depende de otros changes abiertos.
