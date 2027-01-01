# Spec Delta — ci-codecov-evaluation

## Purpose

Evaluate Codecov (trends, PR comments, carryforward flags) vs. self-hosted coverage tracking, and document the adoption decision.

## ADDED Requirements

### Requirement: Codecov adoption decision SHALL be documented

A documented evaluation SHALL compare Codecov (free for public repos) against self-hosted (coverage-history.json + sticky comments) and record the decision.

#### Scenario: Evaluation completed

- **WHEN** the evaluation is complete
- **THEN** a decision document SHALL exist in `docs/ci-cd/` with pros/cons of each approach
- **AND** the decision SHALL be: adopt Codecov OR document self-hosted as sufficient
- **Test:** Unit

#### Scenario: Evaluation missing fails

- **WHEN** no evaluation document exists
- **THEN** the gate SHALL fail
- **Test:** Unit

### Requirement: If Codecov adopted, carryforward flags SHALL be configured

If Codecov is adopted, carryforward flags SHALL be configured for partial/TIA runs to inherit last full upload.

#### Scenario: Carryforward configured (conditional)

- **WHEN** Codecov is adopted
- **THEN** `codecov.yml` SHALL configure carryforward flags for unit/integration/e2e
- **AND** TIA partial runs SHALL inherit last full coverage
- **Test:** Integration
