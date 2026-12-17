# Rate-limit burst shape (limite+margen, pocos segundos, una sola fuente)

## Why

Cambiar el escenario de ráfaga a 'límite configurado + margen' en pocos segundos desde una sola fuente; tomar el límite de una sola fuente (adjust-global-rate-limit via rate-limit-parity). AWS prohíbe request flooding.

## What Changes

- Implementar el ajuste de la caja consolidada (Stages 7/9/11).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitación.

## Dependencias

- Ver delta report Stages 7/9/11.
