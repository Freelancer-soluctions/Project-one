# Export DORA Metrics (5 metricas)

## Why

Exportar las cinco metricas DORA vigentes (change lead time, deployment frequency, failed deployment recovery time, change fail rate, deployment rework rate); quitar nota AI/ML/LLM only.

## What Changes

- Fuente: dora.dev. Reporte, no gate de merge.

## Capabilities

- New: cd-stage11-dora-export

## Impact

- Affected workflows: .github/workflows/ (Stage 7/8/9/11 pipelines)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md
- Affected specs: openspec/specs/ (new capabilities)

## Consumidores

- Stages 9, 10 y 11 consumen los artifacts producidos por este change (cuando aplica).

## Deltas consolidados (caja)

- Fuente: dora.dev. Reporte, no gate de merge.

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitacion.

## Dependencias

- deploy history Stages 7-10

## Veredicto blocking/advisory

- No bloquea merge (reporting), pero el job debe ejecutarse y notificar on failure
