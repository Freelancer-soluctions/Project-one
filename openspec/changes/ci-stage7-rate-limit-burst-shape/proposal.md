# Rate-limit burst shape (limite+margen, pocos segundos, una sola fuente)

## Why

Cambiar el escenario de ráfaga a 'límite configurado + margen' en pocos segundos desde una sola fuente; tomar el límite de una sola fuente (adjust-global-rate-limit via rate-limit-parity). AWS prohíbe request flooding.

## What Changes

- MODIFIES el test de ráfaga ya implementado por ci-stage7-api-security-testing (e2e/security/rate-limit-burst.js). No reimplementa; solo cambia la forma.

## Capabilities

- New: ci-stage7-rate-limit-burst-shape

## Impact

- Affected workflows: .github/workflows/ (Stage 7/8/9/11 pipelines)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md
- Affected specs: openspec/specs/ (new capabilities)

## Consumidores

- Stages 9, 10 y 11 consumen los artifacts producidos por este change (cuando aplica).

## Deltas consolidados (caja)

- MODIFIES el test de ráfaga ya implementado por ci-stage7-api-security-testing (e2e/security/rate-limit-burst.js). No reimplementa; solo cambia la forma.

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitacion.

## Dependencias

- ci-stage7-api-security-testing, adjust-global-rate-limit

## Veredicto blocking/advisory

- Bloqueante (política AWS + validez del gate)
