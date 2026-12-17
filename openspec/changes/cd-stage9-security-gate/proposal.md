# Security gate Stage 9 (consume DAST + Prowler)

## Why

Job que descarga artifacts Stage 7 SECURITY (DAST + Prowler) y emite veredicto fail-closed por severidad.

## What Changes

- Implementar el ajuste de la caja consolidada (Stages 7/9/11).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitación.

## Dependencias

- Ver delta report Stages 7/9/11.
