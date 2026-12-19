# cd-stage10-deploy-aggregator-topology

## Why

Implementa el item correspondiente de la caja DEPLOY (Stage 10 produccion) definida en docs/ci-cd/ci-cd-pipeline-empresarial.md §14.9 y el diagrama §23.3. Definir los modos stage10-deploy-\* en scripts/ci/stage-aggregator-verdict.mjs, el mapeo job->agregador, el enganche a deploy-production.needs y la verificacion de ciclo, siguiendo el patron cd-stage9-aggregator-topology (D1-D6).

## What Changes

- Definir los modos stage10-deploy-\* en scripts/ci/stage-aggregator-verdict.mjs, el mapeo job->agregador, el enganche a deploy-production.needs y la verificacion de ciclo, siguiendo el patron cd-stage9-aggregator-topology (D1-D6).

## Capabilities

- New: cd-stage10-deploy-aggregator-topology

## Impact

- Affected workflows: .github/workflows/deploy.yml (Stage 10 DEPLOY)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md, docs/traceability/cd-stage10-deploy-aggregator-topology.md
- Affected specs: openspec/specs/ (new capability)

## Consumidores

- cd-stage10-deploy-preconditions
- cd-stage10-iac-apply
- cd-stage10-db-expand
- cd-stage10-canary-strategy
- cd-stage10-traffic-router
- cd-stage10-canary-analysis-rollback
- cd-stage10-roll-forward-hotfix
- cd-stage10-cdn-invalidation
- cd-stage10-production-smoke
- cd-stage10-deployment-event-record
- cd-stage10-immutable-release
- cd-stage10-dora-capture

## Dependencias

- cd-stage9-aggregator-topology

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.
- No implementar la fase CONTRACT (diferida a cd-stage10-contract-migrations, release posterior).

## Riesgos

- Sin este change los demas no pueden registrarse en needs.
- Un skip silencioso pasaria un gate de produccion.

## Veredicto blocking/advisory

- Bloqueante
