# Spec Delta

## MODIFIED Requirements

### Requirement: Regresión completa en Stage 7

The `e2e` job in `ci.yml` SHALL remain disabled (`if: false`) for Stage 4. The complete E2E regression (negative
cases, validations, responsive and secondary modules) SHALL be implemented in Stage 7 via the `testing-e2e-regression`
job defined in change `ci-stage7-e2e-regression`. Stage 4 SHALL only run the `@critical` subset
(`ci-e2e-ephemeral-critical`).

#### Scenario: Regresión

- **WHEN** se necesita la regresión E2E completa
- **THEN** se ejecuta en Stage 7 sobre el entorno desplegado
- **AND** Stage 4 solo ejecuta los happy paths `@critical`

#### Scenario: Stage 4 e2e job remains disabled

- **WHEN** the CI pipeline runs on a PR
- **THEN** the `e2e` job in `ci.yml` remains disabled (`if: false`)

#### Scenario: Stage 7 runs full regression

- **WHEN** the Stage 7 post-deploy workflow runs
- **THEN** the `testing-e2e-regression` job executes the complete E2E suite against the deployed environment
