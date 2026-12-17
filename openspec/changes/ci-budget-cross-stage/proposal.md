# Presupuesto de minutos cross-stage

## Why

Extender ci-budget-guard para contabilizar Stage 8/11 (soak, synthetic, Prowler, rescan, mutation) y fallar si se excede el límite.

## What Changes

- Implementar el ajuste de la caja consolidada (Stages 7/9/11).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitación.

## Dependencias

- Ver delta report Stages 7/9/11.
