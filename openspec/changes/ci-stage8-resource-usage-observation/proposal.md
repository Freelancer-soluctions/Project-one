# Resource Usage observation (Stage 8)

## Why

CPU/memoria por pod (metrics-server) muestreada durante las corridas → artifact; I/O, pools, FDs solo si staging tiene Prometheus; si no, 'no disponible'. Observación, sin gate.

## What Changes

- Implementar el ajuste de la caja consolidada (Stage 8).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, runner hosted, HPA) pueden bloquear la habilitación.

## Dependencias

- ci-stage8-performance-preconditions (para los demás); Stage 7 cerrado.
