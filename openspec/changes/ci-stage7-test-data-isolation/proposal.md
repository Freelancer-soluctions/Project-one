# Proposal

## Why

La Caja TESTING del Stage 7 requiere datos de prueba aislados: usuario/tenant dedicado, datos creados y limpiados
por el propio test, sin compartir con UAT manual. El estándar empresarial (test data management) exige aislamiento
per-tenant/per-run con teardown obligatorio. Sin este change, los tests de regresión y smoke compartirían datos con
UAT, causando contaminación y resultados no deterministas.

## What Changes

- Implementar fixtures de datos de prueba dedicados (usuario/tenant) para los tests de Stage 7.
- Cada test crea sus propios datos y los limpia (teardown) al finalizar.
- Los datos de prueba no se comparten con UAT manual ni con otros tests.
- Fixtures reutilizables por smoke y synthetic monitoring.

## Capabilities

### New Capabilities

- `ci-stage7-test-data-isolation`: Fixtures de datos de prueba aislados para Stage 7 (usuario/tenant dedicado,
  create+cleanup por test).

### Modified Capabilities

- (none)

## Impact

- Affected tests: `e2e/` (Playwright tests, fixtures).
- New spec: `openspec/specs/ci-stage7-test-data-isolation/spec.md`.
- Agregador: `stage7-testing-complete` (strict, needs testing-test-data-fixture).

## Non-goals

- No implementa la regresión E2E completa (change separado `ci-stage7-e2e-regression`).
- No implementa smoke journeys (change separado `ci-stage7-smoke-journeys`).
- No modifica el schema de Prisma ni las migraciones.

## Riesgos

- Fixtures mal diseñados pueden dejar datos huérfanos. Mitigación: teardown obligatorio en `afterEach`/`afterAll`.
- Concurrencia entre tests puede causar conflictos. Mitigación: aislamiento por run (unique IDs).

## Dependencias

- Ninguna (change independiente — los fixtures son prerequisito de los consumidores).

## Consumidores

- `ci-stage7-e2e-regression`: La regresión E2E consume los fixtures (task de integración en ese change).
- `ci-stage7-smoke-journeys`: Los smoke tests consumen los fixtures (task de integración en ese change).
- `ci-stage7-synthetic-monitoring`: Los synthetic scripts consumen los fixtures (task de integración en ese change).
