# Design - cd-stage10-deploy-aggregator-topology

## Decisiones

- D1: Modos a crear (8): stage10-deploy-preconditions, stage10-deploy-iac, stage10-deploy-db, stage10-deploy-strategy (incluye traffic-router), stage10-deploy-analysis (incluye roll-forward-hotfix), stage10-deploy-cdn, stage10-deploy-testing (testing-production-smoke), stage10-deploy-governance (deployment-event-record, immutable-release, dora-capture).
- D2: Mapeo job->modo (core, patron cd-stage9 D2):
  · stage10-deploy-preconditions <- cd-stage10-deploy-preconditions
  · stage10-deploy-iac <- cd-stage10-iac-apply
  · stage10-deploy-db <- cd-stage10-db-expand
  · stage10-deploy-strategy <- cd-stage10-canary-strategy, cd-stage10-traffic-router
  · stage10-deploy-analysis <- cd-stage10-canary-analysis-rollback, cd-stage10-roll-forward-hotfix
  · stage10-deploy-cdn <- cd-stage10-cdn-invalidation
  · stage10-deploy-testing <- testing-production-smoke
  · stage10-deploy-governance <- cd-stage10-deployment-event-record, cd-stage10-immutable-release, cd-stage10-dora-capture
  · stage10-deploy-governance <- cd-stage10-deployment-event-record, cd-stage10-immutable-release, cd-stage10-dora-capture
  Cada modo lista sus member jobs; veredicto estricto (failure/cancelled/skipped no autorizado -> fail).
- D3: Ningun skip autorizado para los gates de produccion (skip rompe el agregador), salvo N/A registrado via exit 0 del job de gate.
- D4: timeout-minutes:5 y if:always() solo en los jobs agregador/veredicto.
- D5: deploy-production.needs engancha a stage10-deploy-\* (no a jobs individuales); verificacion de ciclo (no caminos al veredicto raiz).
- D6: Este change aterriza PRIMERO; los otros 8 solo declaran membership en design.md y no escriben needs.

## ADR/RFC

- ADR: cd-stage10-deploy-aggregator-topology implementa item de la caja DEPLOY Stage 10 (§14.9).

## Threat model

- Fail-closed en precondiciones; sin bypass; gates de produccion no se saltan.

## Agregador

- Registrado en stage10-deploy-\* aggregator (dueño: cd-stage10-deploy-aggregator-topology). Membership declarada aqui (incluye testing-production-smoke via stage10-deploy-testing); el registro (needs) solo lo escribe el owner.

## Archivos afectados

- .github/workflows/deploy.yml
- scripts/ci/ (nuevo script del change)
- docs/ci-cd/ci-cd-pipeline-empresarial.md
- docs/traceability/cd-stage10-deploy-aggregator-topology.md

## Review findings

- Review findings (2026-12-19, reviewer v2): modos 8; mapeo 12 jobs; reconciliados Consumidores (incl. testing-production-smoke y 3 governance); job name smoke = testing-production-smoke; root engagement documentado.

## Veredicto

- **Bloqueante**.
