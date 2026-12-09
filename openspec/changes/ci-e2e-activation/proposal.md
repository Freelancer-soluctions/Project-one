## Why

El job `e2e` está deshabilitado (`if: false`, ci.yml:3945) con contrato fijado. No existe un change que documente su activación/actualización para Stage 4 (recorridos críticos Playwright, regresión completa → Stage 7).

## What Changes

- Documentar la activación del job `e2e` (recorridos críticos) y su relación con `ci-e2e-ephemeral-critical`.
- Alinear el job con el agregador `postbuild-tests-complete`.

## Capabilities

### Modified Capabilities

- `ci-e2e`: activación y contrato.

## Impact

- Specs/docs; sin cambios de código directos.
- No afecta producción.
