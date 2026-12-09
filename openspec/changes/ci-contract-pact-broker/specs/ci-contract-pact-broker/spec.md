## Purpose

`can-i-deploy` y `record-deployment` delegados por `ci-contract-pact`.

## ADDED Requirements

### Requirement: can-i-deploy

`can-i-deploy` SHALL correr en PR (rama main) y por entorno ANTES de Stage 6/10.

#### Scenario: can-i-deploy

- **WHEN** se evalúa un deploy
- **THEN** `can-i-deploy` corre en PR (main) y por entorno antes de Stage 6/10

### Requirement: record-deployment

`record-deployment` SHALL correr POST-deploy (fuera del stage).

#### Scenario: record-deployment

- **WHEN** un deploy completa
- **THEN** se ejecuta `record-deployment` POST-deploy
