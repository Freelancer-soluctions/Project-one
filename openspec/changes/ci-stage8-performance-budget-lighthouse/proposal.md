# Performance Budget Lighthouse (Stage 8)

## Why

Lighthouse CI condicional (solo frontend): assert por metrica, mediana 3-5 runs, upload a filesystem, categoria a11y off, no score gate inicial. Warn hasta medir dispersion.

## What Changes

- Condicional solo frontend; warn hasta medir dispersion (3 runs repetidos).

## Capabilities

- New: ci-stage8-performance-budget-lighthouse

## Impact

- Affected workflows: .github/workflows/ (Stage 7/8/9/11 pipelines)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md
- Affected specs: openspec/specs/ (new capabilities)

## Consumidores

- Stages 9, 10 y 11 consumen los artifacts producidos por este change (cuando aplica).

## Deltas consolidados (caja)

- Condicional solo frontend; warn hasta medir dispersion (3 runs repetidos).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitacion.

## Dependencias

- ci-stage8-performance-preconditions

## Veredicto blocking/advisory

- Advisory inicial (warn hasta medir dispersion); blocking tras medir dispersion
