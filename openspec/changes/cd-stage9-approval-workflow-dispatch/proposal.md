# Gate de aprobación Stage 9 vía workflow_dispatch

## Why

Sustituir environment: production (no-op en repo privado+Free) por gate workflow_dispatch con aprobador registrado (vars/allowlist), dejando el original como comentario #. Confirmar plan del repo.

## What Changes

- Implementar el ajuste de la caja consolidada (Stages 7/9/11).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitación.

## Dependencias

- Ver delta report Stages 7/9/11.
