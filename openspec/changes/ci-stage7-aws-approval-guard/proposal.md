# Precondición AWS para DAST activo y ráfaga

## Why

Añadir guard (vars.AWS_PENTEST_APPROVAL_REF) y documentar precondición: EKS no figura en servicios permitidos sin aprobación; confirmación escrita AWS Support o formulario Simulated Events ≥2 semanas. Aplica a DAST activo y ráfaga.

## What Changes

- Implementar el ajuste de la caja consolidada (Stages 7/9/11).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitación.

## Dependencias

- Ver delta report Stages 7/9/11.
