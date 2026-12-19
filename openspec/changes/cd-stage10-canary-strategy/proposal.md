# cd-stage10-canary-strategy

## Why

Implementa el item correspondiente de la caja DEPLOY (Stage 10 produccion) definida en docs/ci-cd/ci-cd-pipeline-empresarial.md §14.9 y el diagrama §23.3. Strategy canary con Argo Rollouts por defecto. Alternativa solo por servicio y con registro: blue-green o rolling. El router de trafico (ALB/Gateway API) es prerequisito para pesos reales.

## What Changes

- Strategy canary con Argo Rollouts por defecto. Alternativa solo por servicio y con registro: blue-green o rolling. El router de trafico (ALB/Gateway API) es prerequisito para pesos reales.

## Capabilities

- New: cd-stage10-canary-strategy

## Impact

- Affected workflows: .github/workflows/deploy.yml (Stage 10 DEPLOY)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md, docs/traceability/cd-stage10-canary-strategy.md
- Affected specs: openspec/specs/ (new capability)

## Consumidores

- cd-stage10-canary-analysis-rollback

## Dependencias

- cd-stage10-db-expand
- cd-stage10-deploy-aggregator-topology

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.
- No implementar la fase CONTRACT (diferida a cd-stage10-contract-migrations, release posterior).

## Riesgos

- Argo Rollouts no instalado en el cluster; mitigacion: verificar previo.

## Veredicto blocking/advisory

- Bloqueante (canary); alternativas opt-in
