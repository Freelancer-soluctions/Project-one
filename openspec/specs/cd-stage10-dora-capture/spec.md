# cd-stage10-dora-capture Specification

## Purpose

cd-stage10-dora-capture implements the corresponding item of the GOVERNANCE box (Stage 10 post-merge) defined in docs/ci-cd/ci-cd-pipeline-empresarial.md §14.11.

## Requirements

### Requirement: cd-stage10-dora-capture

The cd-stage10-dora-capture step SHALL implement: DORA capture: EMITE los eventos (no calcula ni exporta). Insumos: frecuencia (eventos de deploy), lead time (commit -> deploy, con SHA anterior), cambio fallido y retrabajo (marcas de rollback/hotfix del record). Recuperacion y calculo/export -> Stage 11.

#### Scenario: Deploy completado

- WHEN Deploy completado
- THEN eventos DORA emitidos (frecuencia, lead time, marcas).

#### Scenario: Fallo de emision

- WHEN Fallo de emision
- THEN advisory, no bloquea el release.
