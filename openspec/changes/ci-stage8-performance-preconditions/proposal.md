# Performance preconditions (Stage 8)

## Why

Precondiciones del stage: después de Stage 7; concurrency group staging; paridad con prod documentada; cada corrida registra digest/commit/runner/fecha (tags k6); CPU k6 ≤80%; AWS tráfico legítimo + EKS confirmación; terceros en stub; datos sembrados/limpiados. Dueño de los modos stage8-performance/stage8-complete del aggregator.

## What Changes

- Implementar el ajuste de la caja consolidada (Stage 8).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, runner hosted, HPA) pueden bloquear la habilitación.

## Dependencias

- ci-stage8-performance-preconditions (para los demás); Stage 7 cerrado.
