# ci-prebuild-substage-structure Specification (Delta)

## MODIFIED Requirements

### Requirement: Agregadores con checkout

Todo aggregator que ejecute `node scripts/ci/*.mjs` SHALL incluir un paso `actions/checkout` antes de ejecutar el script. Sin checkout, el script no existe en el runner y el aggregator falla con `MODULE_NOT_FOUND`.

#### Scenario: Aggregator con checkout

- **WHEN** un aggregator ejecuta `node scripts/ci/stage-aggregator-verdict.mjs`
- **THEN** el job SHALL tener un paso `actions/checkout` previo
- **AND** el script se ejecuta sin `MODULE_NOT_FOUND`

#### Scenario: Aggregator sin checkout (regresion)

- **WHEN** un aggregator no tiene `actions/checkout`
- **THEN** el script falla con `MODULE_NOT_FOUND`
- **AND** el aggregator reporta failure
