# Proposal

## Why

La regresión E2E completa (casos negativos, validaciones, responsive y módulos secundarios) ya está declarada como
propiedad de Stage 7 en el spec `ci-e2e` (requirement: "La regresión E2E completa SHALL pertenecer a Stage 7, no a
Stage 4"), pero no existe un change que la implemente. Stage 4 solo ejecuta el subset `@critical` (change
`ci-e2e-ephemeral-critical`); la regresión completa queda sin cobertura automatizada post-deploy.

Además, la política de navegadores (Chromium siempre; Firefox/WebKit solo con evidencia), el presupuesto de CI
($12/mes repos privados, runners gratis en públicos), y la eliminación de Cypress como alternativa (single framework
Playwright) necesitan formalizarse como requisitos verificables.

## What Changes

- Implementar job `testing-e2e-regression` en el workflow de Stage 7 (post-deploy) que ejecuta la regresión E2E
  completa de Playwright contra el entorno desplegado.
- Definir política de navegadores: Chromium siempre; Firefox y WebKit solo se añaden con evidencia (analítica sobre
  umbral definido o requisito contractual). WebKit de Playwright NO certifica Safari real.
- Regresión completa en merge a main o nocturna; @smoke en cada deploy.
- Evidencia: JUnit + traces como artifact (insumo del Acceptance record).
- Eliminar Cypress como alternativa: un solo framework (Playwright) para evitar doble mantenimiento.

Nota: El presupuesto de CI se verifica en `ci-stage7-ci-budget-guard`. Los datos de prueba aislados se implementan en `ci-stage7-test-data-isolation`. Este change consume ambos.

## Capabilities

### New Capabilities

- `ci-stage7-e2e-regression`: Job de regresión E2E completa en Stage 7 con política de navegadores evidence-gated,
  presupuesto de CI verificable, y evidencia JUnit+traces como artifact.

### Modified Capabilities

- `ci-e2e`: El requirement "La regresión E2E completa SHALL pertenecer a Stage 7" se materializa en este change con
  la implementación del job `testing-e2e-regression`.

## Impact

- Affected workflows: `.github/workflows/deploy.yml` (Stage 7 post-deploy), nuevo job `testing-e2e-regression`.
- Affected specs: `openspec/specs/ci-e2e/spec.md` (modified requirement).
- Affected tests: `e2e/` (Playwright tests, regresión completa).
- New spec: `openspec/specs/ci-stage7-e2e-regression/spec.md`.
- Agregador: `stage7-testing-complete` (strict, needs testing-e2e-regression).

## Non-goals

- No se activa el job `e2e` de Stage 4 (sigue deshabilitado, propiedad de `ci-e2e-ephemeral-critical`).
- No se implementa synthetic monitoring (change separado `ci-stage7-synthetic-monitoring`).
- No se implementa UAT/acceptance record (change separado `ci-stage7-acceptance-record`).
- No se implementa test data isolation (change separado `ci-stage7-test-data-isolation`).

## Riesgos

- La regresión E2E completa puede ser lenta (>10 min). Mitigación: ejecutar en merge/nocturna, no en cada PR.
- Firefox/WebKit pueden tener flakiness en CI. Mitigación: solo activar con evidencia.
- El presupuesto de CI en repos privados puede agotarse. Mitigación: regresión en merge/nocturna, @smoke en cada deploy.

## Dependencias

- `ci-e2e-ephemeral-critical`: El subset @critical de Stage 4 debe estar estable antes de agregar la regresión completa.
- `ci-stage7-test-data-isolation`: Los datos de prueba dedicados deben existir antes de ejecutar la regresión.
- `ci-stage7-smoke-journeys`: El smoke suite debe estar implementado para que la regresión dependa de él (needs: testing-smoke-journeys). La relación es de job (fail-fast), no de change.

## Nota de integración cross-change (agregadores)

Este change es el anfitrión de los agregadores `stage7-testing-complete`, `stage7-acceptance-complete` y
`stage7-complete`. Las tasks 3.1-3.4 crean y registran los agregadores en `stage-aggregator-verdict.mjs`.

Orden de implementación para los agregadores (intercalado con acceptance-record):

1. e2e-regression tasks 1-2 y 3.1 (`stage7-testing-complete`) — crea el agregador de testing.
2. `ci-stage7-acceptance-record` (todas sus tasks) — crea el job `governance-acceptance-record` y lo añade a `stage7-acceptance-complete`.
3. e2e-regression tasks 3.2-3.3-3.4 (`stage7-acceptance-complete` y `stage7-complete`) — registra los agregadores restantes.

Los jobs de otros changes (`testing-smoke-journeys`, `testing-test-data-fixture`, `governance-ci-budget-check`,
`monitoring-synthetic-probe`) se añaden a los needs de `stage7-testing-complete` (task 3.1). Estas integraciones
requieren que los changes correspondientes estén implementados primero.
