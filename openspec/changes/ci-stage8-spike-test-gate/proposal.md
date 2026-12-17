# Spike Testing k6 gate (Stage 8)

## Why

Spike k6 ~7 min: base->rafaga->recuperacion; p95/error vuelven a banda base +-10% (heuristica k6, calibrar).

## What Changes

- Gate por release candidate.

## Capabilities

- New: ci-stage8-spike-test-gate

## Impact

- Affected workflows: .github/workflows/ (Stage 7/8/9/11 pipelines)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md
- Affected specs: openspec/specs/ (new capabilities)

## Consumidores

- Stages 9, 10 y 11 consumen los artifacts producidos por este change (cuando aplica).

## Deltas consolidados (caja)

- Gate por release candidate.

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitacion.

## Dependencias

- ci-stage8-performance-preconditions

## Veredicto blocking/advisory

- Bloqueante
