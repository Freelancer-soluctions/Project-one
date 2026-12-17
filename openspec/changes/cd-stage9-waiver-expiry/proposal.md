# Waiver vencido bloquea

## Why

Añadir regla de expiración al veredicto Stage 9 (release-readiness-report o gate): waiver con fecha vencida bloquea.

## What Changes

- Implementar el ajuste de la caja consolidada (Stages 7/9/11).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitación.

## Dependencias

- Ver delta report Stages 7/9/11.
