# Stress/Breakpoint Testing k6 (Stage 8)

## Why

Stress INFORMATIVO + supervivencia; carga > promedio; programado/manual; capacidad (breakpoint): solo workflow_dispatch, sin gate. Advisory por diseño.

## What Changes

- Informativo por diseño (sin stable pass/fail for capacity discovery).

## Capabilities

- New: ci-stage8-stress-breakpoint

## Impact

- Affected workflows: .github/workflows/ (Stage 7/8/9/11 pipelines)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md
- Affected specs: openspec/specs/ (new capabilities)

## Consumidores

- Stages 9, 10 y 11 consumen los artifacts producidos por este change (cuando aplica).

## Deltas consolidados (caja)

- Informativo por diseño (sin stable pass/fail for capacity discovery).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitacion.

## Dependencias

- ci-stage8-performance-preconditions

## Veredicto blocking/advisory

- Advisory por diseño (justificado: capacity/breakpoint discovery no tiene pass/fail estable)
