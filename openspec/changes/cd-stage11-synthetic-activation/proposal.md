# Activación Synthetic Monitoring (Stage 11)

## Why

Descomentar cron en synthetic-monitoring.yml y setear vars.SYNTHETIC_MONITORING_ENABLED; cadencia 6 h (~600 min/mes); Checkly Hobby no para prod.

## What Changes

- Implementar el ajuste de la caja consolidada (Stages 7/9/11).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitación.

## Dependencias

- Ver delta report Stages 7/9/11.
