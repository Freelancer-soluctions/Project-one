# Spike Testing k6 gate (Stage 8)

## Why

Spike k6 ~7 min: base→ráfaga→recuperación; p95/error vuelven a banda base ±10% (heurística k6, calibrar).

## What Changes

- Implementar el ajuste de la caja consolidada (Stage 8).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, runner hosted, HPA) pueden bloquear la habilitación.

## Dependencias

- ci-stage8-performance-preconditions (para los demás); Stage 7 cerrado.
