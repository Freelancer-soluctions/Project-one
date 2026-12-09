## Why

La caja "Component Tests (Testing Library/Vitest) · Sharding/paralelización <5 min" de §23.3 lista los component tests en Stage 4, pero la implementación real los ejecuta en Stage 2 (`test-unit-client`, `ci.yml:673`, dentro de `prebuild-tests-complete.needs`). Este change documenta esa colocación y la desviación respecto a §23.3.

## What Changes

- Documentar la colocación real de los component tests (Stage 2, `test-unit-client`).
- Documentar la desviación respecto a §23.3 (que los lista en Stage 4) y la justificación (sharding <5 min, seguridad de sharding ya implementada).
- Verificar sharding <5 min y safety gates (`test-sharding-safety-gates`).

## Capabilities

### Modified Capabilities

- `client-component-testing`: documentación de colocación real y desviación.

## Impact

- Specs/docs; sin cambios de código directos.
- No afecta producción.

## Non-goals

- No migra los component tests a Stage 4 en este change.
- No modifica el agregador.
