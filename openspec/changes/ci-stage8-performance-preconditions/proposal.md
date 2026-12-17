# Performance preconditions (Stage 8)

## Why

Precondiciones del stage: después de Stage 7; concurrency group staging; paridad con prod documentada; cada corrida registra digest/commit/runner/fecha (tags k6); CPU k6 <=80%; AWS tráfico legítimo + EKS confirmación; terceros en stub; datos sembrados/limpiados. Dueño de los modos stage8-performance/stage8-complete del aggregator.

## What Changes

- Fundación del Stage 8. Crea los modos del aggregator (actualmente ausentes).

## Capabilities

- New: ci-stage8-performance-preconditions

## Impact

- Affected workflows: .github/workflows/ (Stage 7/8/9/11 pipelines)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md
- Affected specs: openspec/specs/ (new capabilities)

## Consumidores

- Stages 9, 10 y 11 consumen los artifacts producidos por este change (cuando aplica).

## Deltas consolidados (caja)

- Fundación del Stage 8. Crea los modos del aggregator (actualmente ausentes).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitacion.

## Dependencias

- Stage 7 cerrado (ci-stage7-complete verde)

## Veredicto blocking/advisory

- Bloqueante (fundación del stage)
