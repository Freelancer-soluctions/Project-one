# Activacion Synthetic Monitoring (Stage 11)

## Why

Descomentar cron en synthetic-monitoring.yml y setear vars.SYNTHETIC_MONITORING_ENABLED; cadencia 6 h (~600 min/mes); Checkly Hobby no para prod.

## What Changes

- Scaffolding ya existe (ci-stage7-synthetic-monitoring). Este change solo activa.

## Capabilities

- New: cd-stage11-synthetic-activation

## Impact

- Affected workflows: .github/workflows/ (Stage 7/8/9/11 pipelines)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md
- Affected specs: openspec/specs/ (new capabilities)

## Consumidores

- Stages 9, 10 y 11 consumen los artifacts producidos por este change (cuando aplica).

## Deltas consolidados (caja)

- Scaffolding ya existe (ci-stage7-synthetic-monitoring). Este change solo activa.

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitacion.

## Dependencias

- ci-stage7-synthetic-monitoring

## Veredicto blocking/advisory

- Bloqueante para la activacion (presupuesto: 600 min/mes)
