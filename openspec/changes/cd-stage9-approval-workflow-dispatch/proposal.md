# Stage 9 approval gate via workflow_dispatch

## Why

Sustituir environment: production (no-op en repo privado+Free) por gate workflow_dispatch con aprobador registrado (vars/allowlist), dejando el original como comentario #. Confirmar plan del repo.

## What Changes

- Gate humano para repos privados en Free (environments/required reviewers no disponibles).

## Capabilities

- New: cd-stage9-approval-workflow-dispatch

## Impact

- Affected workflows: .github/workflows/ (Stage 7/8/9/11 pipelines)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md
- Affected specs: openspec/specs/ (new capabilities)

## Consumidores

- Stages 9, 10 y 11 consumen los artifacts producidos por este change (cuando aplica).

## Deltas consolidados (caja)

- Gate humano para repos privados en Free (environments/required reviewers no disponibles).

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitacion.

## Dependencias

- Confirmar visibilidad del repo (publico vs privado)

## Veredicto blocking/advisory

- Bloqueante (sin esto el gate humano no existe hoy en privado+Free)
