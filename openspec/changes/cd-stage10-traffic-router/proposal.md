# cd-stage10-traffic-router

## Why

Implementa el item correspondiente de la caja DEPLOY (Stage 10 produccion) definida en docs/ci-cd/ci-cd-pipeline-empresarial.md §14.9 y el diagrama §23.3. Router de trafico para pesos reales: ALB (AWS LB Controller >=1.1.5, IP mode, --aws-region + permisos ELB de lectura) o Gateway API [decision pendiente]. Sin router los pasos se limitan a lo que permiten las replicas (best effort).

## What Changes

- Router de trafico para pesos reales: ALB (AWS LB Controller >=1.1.5, IP mode, --aws-region + permisos ELB de lectura) o Gateway API [decision pendiente]. Sin router los pasos se limitan a lo que permiten las replicas (best effort).

## Capabilities

- New: cd-stage10-traffic-router

## Impact

- Affected workflows: .github/workflows/deploy.yml (Stage 10 DEPLOY)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md, docs/traceability/cd-stage10-traffic-router.md
- Affected specs: openspec/specs/ (new capability)

## Consumidores

- cd-stage10-canary-analysis-rollback

## Dependencias

- cd-stage10-canary-strategy
- cd-stage10-deploy-aggregator-topology

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.
- No implementar la fase CONTRACT (diferida a cd-stage10-contract-migrations, release posterior).

## Riesgos

- Decision pendiente ALB vs Gateway API puede bloquear pesos reales.
- Permisos ELB faltantes.

## Veredicto blocking/advisory

- Bloqueante para ALB; advisory para Gateway API hasta decision
