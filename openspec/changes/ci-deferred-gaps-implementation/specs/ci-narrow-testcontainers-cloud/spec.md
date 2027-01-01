# Spec Delta — ci-narrow-testcontainers-cloud

## Purpose

Evaluate Testcontainers Cloud for managed remote containers in CI and document the adoption decision.

## ADDED Requirements

### Requirement: Testcontainers Cloud evaluation SHALL be documented

A documented evaluation SHALL compare Testcontainers Cloud against self-hosted Docker in GitHub Actions and record the decision.

#### Scenario: Evaluation completed

- **WHEN** the evaluation is complete
- **THEN** a decision document SHALL exist in `docs/ci-cd/` with pros/cons
- **AND** the decision SHALL be: adopt Testcontainers Cloud OR document self-hosted as sufficient
- **AND** governance implications (external tokens in CI) SHALL be addressed
- **Test:** Unit

#### Scenario: Evaluation missing fails

- **WHEN** no evaluation document exists
- **THEN** the gate SHALL fail
- **Test:** Unit
