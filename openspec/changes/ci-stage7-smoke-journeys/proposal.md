# Proposal

## Why

El Stage 7 necesita una Smoke Suite de flujos críticos de usuario que corre como fail-fast antes de la regresión
completa. Esta suite es distinta del Deployment Smoke Test de Stage 6 (que verifica health/digest/migraciones).
Los smoke tests de Stage 7 verifican flujos de usuario críticos (login, checkout, etc.) usando tests etiquetados
con @smoke.

El estándar empresarial (smoke vs regression triad) establece que smoke tests son un subconjunto mínimo que
verifica que el sistema arranca y los flujos críticos funcionan tras un deploy.

## What Changes

- Implementar Smoke Suite con tests etiquetados @smoke en la misma suite Playwright.
- Ejecución con `--grep @smoke` como fail-fast (corre primero).
- Explícitamente distinto del Deployment Smoke Test de Stage 6.
- Eliminar "Checkly" del nombre (monitoreo sintético es otra línea).
- Bloqueante desde día 1: si un smoke test falla, el stage falla.

## Capabilities

### New Capabilities

- `ci-stage7-smoke-journeys`: Smoke Suite de flujos críticos de usuario en Stage 7, fail-fast, distinto del
  deployment smoke de Stage 6.

### Modified Capabilities

- (none)

## Impact

- Affected tests: `e2e/` (tests con tag @smoke).
- Affected workflows: `.github/workflows/deploy.yml` (Stage 7), job `testing-smoke-journeys`.
- New spec: `openspec/specs/ci-stage7-smoke-journeys/spec.md`.
- Agregador: `stage7-testing-complete` (strict, needs testing-smoke-journeys).

## Non-goals

- No implementa la regresión E2E completa (change separado `ci-stage7-e2e-regression`).
- No implementa synthetic monitoring (change separado `ci-stage7-synthetic-monitoring`).
- No implementa UAT/acceptance (change separado `ci-stage7-acceptance-record`).

## Riesgos

- Smoke tests pueden ser flaky si dependen de datos compartidos. Mitigación: usar fixtures de `ci-stage7-test-data-isolation`.
- Si la suite @smoke es demasiado grande, deja de ser "smoke". Mitigación: mantener acotada (< 5 min).

## Dependencias

- `ci-stage7-test-data-isolation`: Los smoke tests consumen los fixtures de datos.

## Orden de ejecución (job-level)

- `testing-smoke-journeys` se ejecuta ANTES de `testing-e2e-regression` (fail-fast). La dependencia de change es
  solo sobre test-data-isolation (fixtures). La relación con e2e-regression es de orden de job, no de change.
