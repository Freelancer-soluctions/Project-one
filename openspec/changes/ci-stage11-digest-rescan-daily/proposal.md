# Rescan diario de digests con Trivy

## Why

Añadir cron diario (~5 min/dia ~150 min/mes) que re-escanea digests desplegados; contar en presupuesto de minutos.

## What Changes

- Workflow trivy-digest-daily.yml ya creado (action pinned).

## Capabilities

- New: ci-stage11-digest-rescan-daily

## Impact

- Affected workflows: .github/workflows/ (Stage 7/8/9/11 pipelines)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md
- Affected specs: openspec/specs/ (new capabilities)

## Consumidores

- Stages 9, 10 y 11 consumen los artifacts producidos por este change (cuando aplica).

## Deltas consolidados (caja)

- Workflow trivy-digest-daily.yml ya creado (action pinned).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitacion.

## Dependencias

- ci-budget-cross-stage (contabilizacion)

## Veredicto blocking/advisory

- Bloqueante (mismo posture que Trivy gate)
