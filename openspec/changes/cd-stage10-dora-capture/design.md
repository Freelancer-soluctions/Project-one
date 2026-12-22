# Design - cd-stage10-dora-capture

## Decisiones

- D1: Solo EMITE eventos; no calcula ni exporta (eso es Stage 11).
- D2: Insumos emitidos: frecuencia (eventos de deploy), lead time (commit -> deploy con SHA anterior), cambio fallido y retrabajo (marcas de rollback/hotfix del record).
- D3: Los eventos se emiten en un job separado (cd-stage10-dora-capture) con if: always(); no se mezclan con el record (atomicidad D8 del record).
- D4: Advisory desde dia 1: la emision no bloquea el release. El job es best-effort y termina siempre exit 0 (fallos reportados como warning) para no entrar en conflicto con el veredicto estricto de stage10-deploy-governance (topology D2).

## ADR/RFC

- ADR: cd-stage10-dora-capture implementa item del box GOVERNANCE Stage 10 (§14.11).

## Threat model

- Audit trail inmutable; procedencia condicional segun visibilidad del repo; sin bypass.

## Agregador

- Registrado en stage10-deploy-\* aggregator (dueño: cd-stage10-deploy-aggregator-topology). Enganche via cd-stage10-deployment-event-record.

## Archivos afectados

- .github/workflows/deploy.yml
- scripts/ci/
- docs/ci-cd/ci-cd-pipeline-empresarial.md
- docs/traceability/cd-stage10-dora-capture.md

## Review findings

- Creado tras investigacion del box GOVERNANCE (Stage 10) por @researcher.

## Veredicto

- **Advisory (emision no bloquea el release)**.
