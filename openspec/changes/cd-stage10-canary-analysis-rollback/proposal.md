# cd-stage10-canary-analysis-rollback

## Why

Implementa el item correspondiente de la caja DEPLOY (Stage 10 produccion) definida en docs/ci-cd/ci-cd-pipeline-empresarial.md §14.9 y el diagrama §23.3. Canary analysis automatizado (Prometheus; umbrales desde baseline Stage 8). Toda successCondition exige len(result) > 0 (datos vacios NO aprueban). Minimo de requests antes de puntuar [valor a definir]. Inconcluso = el rollout se pausa en su paso hasta decision humana (resume/abort). Fallo -> aborta; el analisis de fondo devuelve el peso del canary a 0 (Auto-rollback [FF]). Poco trafico: extender duracion del paso o aceptar canary solo de salud.

## What Changes

- Canary analysis automatizado (Prometheus; umbrales desde baseline Stage 8). Toda successCondition exige len(result) > 0 (datos vacios NO aprueban). Minimo de requests antes de puntuar [valor a definir]. Inconcluso = el rollout se pausa en su paso hasta decision humana (resume/abort). Fallo -> aborta; el analisis de fondo devuelve el peso del canary a 0 (Auto-rollback [FF]). Poco trafico: extender duracion del paso o aceptar canary solo de salud.

## Capabilities

- New: cd-stage10-canary-analysis-rollback

## Impact

- Affected workflows: .github/workflows/deploy.yml (Stage 10 DEPLOY)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md, docs/traceability/cd-stage10-canary-analysis-rollback.md
- Affected specs: openspec/specs/ (new capability)

## Consumidores

- cd-stage10-roll-forward-hotfix
- cd-stage10-cdn-invalidation

## Dependencias

- cd-stage10-traffic-router
- cd-stage10-canary-strategy
- cd-stage10-deploy-aggregator-topology

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.
- No implementar la fase CONTRACT (diferida a cd-stage10-contract-migrations, release posterior).

## Riesgos

- Prometheus no responde: comportamiento no documentado en Argo Rollouts (sin verificar); mitigacion: fail-closed.
- Poco trafico impide deteccion de regresiones sutiles.

## Veredicto blocking/advisory

- Bloqueante, excepto umbral minimo de requests: advisory hasta definir el valor
