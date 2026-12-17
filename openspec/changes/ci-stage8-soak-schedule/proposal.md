# Soak Testing k6 schedule (Stage 8)

## Why

Soak SEMANAL/MENSUAL o pre-release ≤6h/job (típico 2–8h); carga promedio sostenida; gate pendiente de memoria (working set) tras calentamiento; derivas p95/error; evidencia vigente: Stage 9 exige soak reciente misma línea de versión.

## What Changes

- Implementar el ajuste de la caja consolidada (Stage 8).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, runner hosted, HPA) pueden bloquear la habilitación.

## Dependencias

- ci-stage8-performance-preconditions (para los demás); Stage 7 cerrado.
