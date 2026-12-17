# Load Testing k6 gate (Stage 8)

## Why

Perf smoke previo; constant-arrival-rate; thresholds p95+error+dropped_iterations; preAllocatedVUs/maxVUs; contador propio 429; abortOnFail+delayAbortEval; umbrales PRD/NFR o warn-only ≤3 corridas; salida summary JSON + baseline.json (consumen 9/10/11). QUITADO Locust.

## What Changes

- Implementar el ajuste de la caja consolidada (Stage 8).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, runner hosted, HPA) pueden bloquear la habilitación.

## Dependencias

- ci-stage8-performance-preconditions (para los demás); Stage 7 cerrado.
