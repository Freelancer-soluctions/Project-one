# cd-stage10-dora-capture

## Why

Implementa el item correspondiente del box GOVERNANCE (Stage 10 post-merge) definido en docs/ci-cd/ci-cd-pipeline-empresarial.md §14.11 y el diagrama §23.3. DORA capture: EMITE los eventos (no calcula ni exporta). Insumos: frecuencia (eventos de deploy), lead time (commit -> deploy, con SHA anterior), cambio fallido y retrabajo (marcas de rollback/hotfix del record). Recuperacion y calculo/export -> Stage 11.

## What Changes

- DORA capture: EMITE los eventos (no calcula ni exporta). Insumos: frecuencia (eventos de deploy), lead time (commit -> deploy, con SHA anterior), cambio fallido y retrabajo (marcas de rollback/hotfix del record). Recuperacion y calculo/export -> Stage 11.

## Capabilities

- New: cd-stage10-dora-capture

## Impact

- Affected workflows: .github/workflows/deploy.yml (Stage 10 GOVERNANCE)
- Affected scripts: scripts/ci/
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md, docs/traceability/cd-stage10-dora-capture.md
- Affected specs: openspec/specs/ (new capability)

## Consumidores

- cd-stage11-dora-export

## Dependencias

- cd-stage10-deployment-event-record
- cd-stage10-deploy-aggregator-topology

## Non-goals

- No calcula ni exporta DORA (Stage 11).
- No audit trail export / SBOM archival inmutable (Stage 11).
- No License Compliance final gate (movido a Stage 9).
- No FOSSA ni ServiceNow/Jira (sin presupuesto).

## Riesgos

- Contrato de eventos debe alinearse con cd-stage11-dora-export.

## Veredicto blocking/advisory

- Advisory (emision no bloquea el release)
