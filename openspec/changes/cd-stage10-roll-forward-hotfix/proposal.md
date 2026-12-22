# cd-stage10-roll-forward-hotfix

## Why

Implementa el item correspondiente de la caja DEPLOY (Stage 10 produccion) definida en docs/ci-cd/ci-cd-pipeline-empresarial.md §14.9 y el diagrama §23.3. Roll-forward / hotfix-forward [F1]: regla de decision — se usa cuando el rollback ya no es seguro (se ejecuto CONTRACT o hay datos escritos en formato nuevo). El hotfix pasa por el mismo pipeline con el checklist reducido de Stage 9.

## What Changes

- Roll-forward / hotfix-forward [F1]: regla de decision — se usa cuando el rollback ya no es seguro (se ejecuto CONTRACT o hay datos escritos en formato nuevo). El hotfix pasa por el mismo pipeline con el checklist reducido de Stage 9.

## Capabilities

- New: cd-stage10-roll-forward-hotfix

## Impact

- Affected workflows: .github/workflows/deploy.yml (Stage 10 DEPLOY)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md, docs/traceability/cd-stage10-roll-forward-hotfix.md
- Affected specs: openspec/specs/ (new capability)

## Consumidores

- Ninguno (terminal del flujo DEPLOY).

## Dependencias

- cd-stage10-canary-analysis-rollback
- cd-stage9-acceptance-verification
- cd-stage10-deploy-aggregator-topology

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.
- No implementar la fase CONTRACT (diferida a cd-stage10-contract-migrations, release posterior).

## Riesgos

- Decision mal aplicada puede causar perdida de datos; mitigacion: regla documentada + revision humana.

## Veredicto blocking/advisory

- Bloqueante (politica)
