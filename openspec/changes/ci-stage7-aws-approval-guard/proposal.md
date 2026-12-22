# Precondición AWS para DAST activo y ráfaga

## Why

Añadir guard (vars.AWS_PENTEST_APPROVAL_REF) y documentar precondición: EKS no figura en servicios permitidos sin aprobación; confirmación escrita AWS Support o formulario Simulated Events >=2 semanas. Aplica a DAST activo y ráfaga.

## What Changes

- Precondición externa para ci-stage7-dast-active-scan y ci-stage7-api-security-testing. No reimplementa DAST.

## Capabilities

- New: ci-stage7-aws-approval-guard

## Impact

- Affected workflows: .github/workflows/ (Stage 7/8/9/11 pipelines)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md
- Affected specs: openspec/specs/ (new capabilities)

## Consumidores

- Stages 9, 10 y 11 consumen los artifacts producidos por este change (cuando aplica).

## Deltas consolidados (caja)

- Precondición externa para ci-stage7-dast-active-scan y ci-stage7-api-security-testing. No reimplementa DAST.

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitacion.

## Dependencias

- ci-stage7-dast-active-scan, ci-stage7-api-security-testing

## Veredicto blocking/advisory

- Bloqueante externo (antes de habilitar DAST activo/burst real)
