# Stress/Breakpoint Testing k6 (Stage 8)

## Why

Stress INFORMATIVO + supervivencia; carga > promedio; programado/manual; capacidad (breakpoint): solo workflow_dispatch, sin gate. Advisory por diseño.

## What Changes

- Implementar el ajuste de la caja consolidada (Stage 8).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, runner hosted, HPA) pueden bloquear la habilitación.

## Dependencias

- ci-stage8-performance-preconditions (para los demás); Stage 7 cerrado.
