# Resource Usage observation (Stage 8)

## Why

CPU/memoria por pod (metrics-server) muestreada durante las corridas -> artifact; I/O, pools, FDs solo si staging tiene Prometheus; si no, 'no disponible'. Observacion, sin gate.

## What Changes

- Observacion pura; Prometheus condicional; sin threshold definido.

## Capabilities

- New: ci-stage8-resource-usage-observation

## Impact

- Affected workflows: .github/workflows/ (Stage 7/8/9/11 pipelines)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md
- Affected specs: openspec/specs/ (new capabilities)

## Consumidores

- Stages 9, 10 y 11 consumen los artifacts producidos por este change (cuando aplica).

## Deltas consolidados (caja)

- Observacion pura; Prometheus condicional; sin threshold definido.

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitacion.

## Dependencias

- ci-stage8-performance-preconditions

## Veredicto blocking/advisory

- Advisory por diseño (justificado: observacion pura, sin threshold)
