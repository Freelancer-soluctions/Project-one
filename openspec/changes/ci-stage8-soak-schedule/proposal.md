# Soak Testing k6 schedule (Stage 8)

## Why

Soak SEMANAL/MENSUAL o pre-release <=6h/job (tipico 2-8h); carga promedio sostenida; gate pendiente de memoria (working set) tras calentamiento; derivas p95/error; evidencia vigente: Stage 9 exige soak reciente misma linea de version.

## What Changes

- Gate de memoria (working set) tras calentamiento.

## Capabilities

- New: ci-stage8-soak-schedule

## Impact

- Affected workflows: .github/workflows/ (Stage 7/8/9/11 pipelines)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md
- Affected specs: openspec/specs/ (new capabilities)

## Consumidores

- Stages 9, 10 y 11 consumen los artifacts producidos por este change (cuando aplica).

## Deltas consolidados (caja)

- Gate de memoria (working set) tras calentamiento.

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitacion.

## Dependencias

- ci-stage8-performance-preconditions, ci-stage8-load-test-gate (baseline)

## Veredicto blocking/advisory

- Bloqueante (presencia de evidencia + job); thresholds advisory time-boxed
