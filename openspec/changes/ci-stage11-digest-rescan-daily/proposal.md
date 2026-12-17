# Rescan diario de digests con Trivy

## Why

Añadir cron diario (~5 min/día ≈150 min/mes) que re-escanea digests desplegados; contar en presupuesto de minutos.

## What Changes

- Implementar el ajuste de la caja consolidada (Stages 7/9/11).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitación.

## Dependencias

- Ver delta report Stages 7/9/11.
