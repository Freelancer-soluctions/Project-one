## Why

La caja "Component Tests (Testing Library/Vitest) · Sharding/paralelización <5 min" de §23.3 no tiene change que la cubra (aunque `client-component-testing` y `ci-test-sharding` existen en main specs y están implementados). Este change documenta la actualización para Stage 4.

## What Changes

- Documentar la actualización de component tests + sharding para Stage 4 (job en `postbuild-tests-complete.needs`).
- Verificar sharding <5 min y safety gates (test-sharding-safety-gates).

## Capabilities

### Modified Capabilities

- `client-component-testing`: actualización Stage 4.

## Impact

- Specs/docs; sin cambios de código directos.
- No afecta producción.
