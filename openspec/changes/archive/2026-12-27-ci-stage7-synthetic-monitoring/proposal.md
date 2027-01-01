# Proposal

## Why

Stage 7 necesita scripts de synthetic monitoring que reutilizan los tests @smoke, ejecutándose contra producción
con una frecuencia dimensionada al presupuesto de CI. La activación productiva se defiere a Stage 11, pero el
scaffolding, la política de frecuencia y la validación deben estar listos y bloqueantes desde día 1.

Checkly Hobby no es viable para producción (términos no cubren plan gratuito). Datadog Synthetics es de pago
($12/1k browser, $5/10k API anual). La implementación es un workflow programado de Playwright @smoke contra
producción.

## What Changes

- Implementar workflow de Playwright @smoke contra producción (CREADO PERO DESACTIVADO hasta Stage 11).
- El workflow se crea con el bloque `schedule` activo (cron 6 h) y un gate `if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'`; las corridas productivas arrancan solo al setear la env var (Stage 11).
- Frecuencia: cada 6h ≈ 600 min/mes (~5 min/corrida); cada hora excede el plan.
- Checkly Hobby: NO para producción. Solo con confirmación escrita de Checkly o en Starter.
- Datadog Synthetics: de pago, no viable sin presupuesto.
- Bloqueante desde día 1: valida scaffolding y scripts; activación productiva en Stage 11.

## Capabilities

### New Capabilities

- `ci-stage7-synthetic-monitoring`: Workflow programado de Playwright @smoke contra producción con frecuencia
  dimensionada al presupuesto de CI. Bloqueante desde día 1.

### Modified Capabilities

- (none)

## Impact

- Affected workflows: `.github/workflows/` (nuevo workflow `synthetic-monitoring.yml`).
- New spec: `openspec/specs/ci-stage7-synthetic-monitoring/spec.md`.
- Agregador: `stage7-testing-complete` (strict, needs monitoring-synthetic-probe).

## Non-goals

- No implementa la activación productiva (Stage 11).
- No implementa Checkly (decisión de diseño: no para producción).
- No implementa Datadog Synthetics (de pago, no viable).
- No implementa la regresión E2E completa (change separado `ci-stage7-e2e-regression`).

## Riesgos

- Synthetic monitoring contra producción puede afectar datos reales. Mitigación: usar @smoke (flujos críticos, no
  mutaciones de datos).
- Frecuencia puede agotar presupuesto. Mitigación: cada 6h ≈ 600 min/mes, no cada hora.

## Dependencias

- `ci-stage7-smoke-journeys`: Los scripts @smoke deben existir.
- `ci-stage7-ci-budget-guard`: El presupuesto debe verificarse.
- `ci-stage7-test-data-isolation`: Los scripts @smoke consumen los fixtures aislados.
