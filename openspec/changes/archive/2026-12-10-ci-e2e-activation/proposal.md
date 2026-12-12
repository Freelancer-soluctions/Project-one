## Why

El job `e2e` está deshabilitado (`if: false`, ci.yml) con contrato fijado. No existe un change que documente su estado y la ruta de activación para Stage 4 (recorridos críticos Playwright, regresión completa → Stage 7).

## What Changes

- Documentar el estado actual del job `e2e` (desactivado por diseño) y la ruta de activación.
- Declarar precedencia: `ci-e2e-ephemeral-critical` es dueño del subset crítico (job nuevo); `e2e` permanece desactivado hasta activación explícita.
- Al activar: flip `if: false`, quitar `e2e` de `DISABLED_JOBS['postbuild-tests']` (`scripts/ci/stage-aggregator-verdict.mjs:47`), aplicar cláusula TIA (comentario en `ci.yml` junto al job `e2e`).

## Capabilities

### Modified Capabilities

- `ci-e2e`: documentación de estado y ruta de activación.

## Impact

- Specs/docs; sin cambios de código directos (activación futura).
- No afecta producción.

## Non-goals

- No activa el job en este change.
- No modifica `ci-e2e-ephemeral-critical`.
