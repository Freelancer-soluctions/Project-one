# Auto-scaling Validation (Stage 8)

## Why

Condicional solo si produccion tiene HPA: HPA staging identico a prod con behavior explicito; mide decision escalar -> replicas Ready -> p95 recuperado; scale-in; si staging no escala nodos: registrar 'nivel nodo NO validado'.

## What Changes

- Condicional solo si prod tiene HPA; authorized conditional skip en aggregator.

## Capabilities

- New: ci-stage8-autoscaling-validation

## Impact

- Affected workflows: .github/workflows/ (Stage 7/8/9/11 pipelines)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md
- Affected specs: openspec/specs/ (new capabilities)

## Consumidores

- Stages 9, 10 y 11 consumen los artifacts producidos por este change (cuando aplica).

## Deltas consolidados (caja)

- Condicional solo si prod tiene HPA; authorized conditional skip en aggregator.

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitacion.

## Dependencias

- ci-stage8-performance-preconditions

## Veredicto blocking/advisory

- Bloqueante cuando aplica (con authorized conditional skip)
