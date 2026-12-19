# Compliance evidence archive Stage 9

## Why

Copia duradera antes de vencer el artifact (90 d) de evidencia Stage 7 + manifiesto + resumenes Stage 8; verificar hashes SHA-256 contra el manifiesto.

## What Changes

- Fuente del manifiesto: ci-stage7-release-readiness-report.

## Capabilities

- New: cd-stage9-evidence-archive

## Impact

- Affected workflows: .github/workflows/ (Stage 7/8/9/11 pipelines)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md
- Affected specs: openspec/specs/ (new capabilities)

## Consumidores

- Stages 9, 10 y 11 consumen los artifacts producidos por este change (cuando aplica).

## Deltas consolidados (caja)

- Fuente del manifiesto: ci-stage7-release-readiness-report.

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitacion.

## Dependencias

- ci-stage7-release-readiness-report, ci-stage8-soak-schedule (resumenes)

## Veredicto blocking/advisory

- Bloqueante (compliance)
