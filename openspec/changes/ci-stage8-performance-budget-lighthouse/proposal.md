# Performance Budget Lighthouse (Stage 8)

## Why

Lighthouse CI condicional (solo frontend): assert por métrica, mediana 3–5 runs, upload a filesystem, categoría a11y off, no score gate inicial. Warn hasta medir dispersión.

## What Changes

- Implementar el ajuste de la caja consolidada (Stage 8).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, runner hosted, HPA) pueden bloquear la habilitación.

## Dependencias

- ci-stage8-performance-preconditions (para los demás); Stage 7 cerrado.
