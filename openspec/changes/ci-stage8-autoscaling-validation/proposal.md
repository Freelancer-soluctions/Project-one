# Auto-scaling Validation (Stage 8)

## Why

Condicional solo si producción tiene HPA: HPA staging idéntico a prod con behavior explícito; mide decisión escalar→réplicas Ready→p95 recuperado; scale-in; si staging no escala nodos: registrar 'nivel nodo NO validado'.

## What Changes

- Implementar el ajuste de la caja consolidada (Stage 8).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, runner hosted, HPA) pueden bloquear la habilitación.

## Dependencias

- ci-stage8-performance-preconditions (para los demás); Stage 7 cerrado.
