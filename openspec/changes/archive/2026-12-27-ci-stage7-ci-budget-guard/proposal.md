# Proposal

## Why

El presupuesto de CI de GitHub Actions es un recurso finito (repos privados: $12/mes a $0.006/min Linux 2-core ≈
2.000 min; se bloquea al agotarse). Cada job se redondea hacia arriba al minuto. El usuario requiere que el
budget guard sea bloqueante desde día 1, incluso aunque el repo sea público hoy (runners gratis). El guard debe
monitorear y verificar el presupuesto, y si el repo pasa a privado, los umbrales se activan automáticamente.

## What Changes

- Implementar job `governance-ci-budget-check` que verifica el presupuesto de CI.
- Validar que el job duration (redondeado al minuto) no exceda el umbral.
- Detectar agotamiento de presupuesto y bloquear (fail-closed).
- En repos públicos: runners estándar gratis → el guard pasa automáticamente (exit 0) pero sigue siendo un job
  que debe pasar.
- En repos privados: aplicar umbrales ($12/mes, ~2.000 min, $0.006/min).

## Capabilities

### New Capabilities

- `ci-stage7-ci-budget-guard`: Job bloqueante que verifica presupuesto de CI (redondeo, agotamiento, umbrales por
  tipo de repo).

### Modified Capabilities

- (none)

## Impact

- Affected workflows: `.github/workflows/deploy.yml` (Stage 7), job `governance-ci-budget-check`.
- New spec: `openspec/specs/ci-stage7-ci-budget-guard/spec.md`.
- Agregador: `stage7-testing-complete` (strict, needs governance-ci-budget-check).

## Non-goals

- No implementa la regresión E2E completa (change separado `ci-stage7-e2e-regression`).
- No implementa synthetic monitoring (change separado `ci-stage7-synthetic-monitoring`).
- No implementa cost optimization (solo verificación de presupuesto).

## Riesgos

- En repos públicos el guard es no-op funcional. Mitigación: documentar condición de re-evaluación.
- Si el repo pasa a privado, los umbrales deben actualizarse. Mitigación: condición documentada en spec.

## Dependencias

Ninguna (change independiente). El budget guard es un prerequisito de otros changes (declarado en sus propuestas), no al revés.

## Orden de ejecución (job-level)

- El budget guard se ejecuta ANTES de la regresión E2E (`needs: governance-ci-budget-check` en `testing-e2e-regression`). El budget guard mide la duración vía API de GitHub Actions, no vía `needs` de e2e-regression.

## Consumidores

- `ci-stage7-e2e-regression`: La regresión E2E depende del budget guard (needs: governance-ci-budget-check) para ejecutarse.
- `ci-stage7-synthetic-monitoring`: El synthetic monitoring depende del budget guard para ejecutarse.
