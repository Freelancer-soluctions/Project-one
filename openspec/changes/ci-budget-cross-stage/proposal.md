# Presupuesto de minutos cross-stage

## Why

Extender ci-budget-guard para contabilizar Stage 8/11 (soak, synthetic, Prowler, rescan, mutation) y fallar si se excede el limite.

## What Changes

- Extiende ci-stage7-ci-budget-guard. Sin segmento stage<NN> por ser cross-stage (excepcion documentada).

## Capabilities

- New: ci-budget-cross-stage

## Impact

- Affected workflows: .github/workflows/ (Stage 7/8/9/11 pipelines)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md
- Affected specs: openspec/specs/ (new capabilities)

## Consumidores

- Stages 9, 10 y 11 consumen los artifacts producidos por este change (cuando aplica).

## Deltas consolidados (caja)

- Extiende ci-stage7-ci-budget-guard. Sin segmento stage<NN> por ser cross-stage (excepcion documentada).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitacion.

## Dependencias

- ci-stage7-ci-budget-guard, ci-stage8-_, ci-stage11-_

## Veredicto blocking/advisory

- Bloqueante (guard)
