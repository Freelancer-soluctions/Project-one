# ci-stage7-ci-budget-guard Specification

## Purpose

Job bloqueante que verifica el presupuesto de CI de GitHub Actions: redondeo al minuto, detección de agotamiento,
y umbrales por tipo de repo (público vs privado). Bloqueante desde día 1.

## Requirements

### Requirement: Budget verification job

The system SHALL have a `governance-ci-budget-check` job in Stage 7 that verifies the CI budget is not exceeded.

#### Scenario: Job exists

- **WHEN** the Stage 7 workflow runs
- **THEN** the `governance-ci-budget-check` job executes

#### Scenario: Job is blocking

- **WHEN** the budget check fails
- **THEN** the Stage 7 testing stage fails (fail-closed)

### Requirement: Minute rounding verification

The system SHALL verify that each job duration is rounded up to the nearest minute (GitHub Actions pricing model).

#### Scenario: Rounding applied

- **WHEN** a job takes 3.2 minutes
- **THEN** the budget check uses 4 minutes (rounded up)

### Requirement: Budget exhaustion detection

The system SHALL detect when the CI budget is exhausted and block further execution.

#### Scenario: Budget exhausted

- **WHEN** the included compute usage is fully consumed
- **THEN** the budget check fails (fail-closed) and usage is blocked

### Requirement: Public repo free runners

The system SHALL recognize that public repos have free standard runners (no budget consumption).

#### Scenario: Public repo passes

- **WHEN** the repository is public
- **THEN** standard runners are free and the budget check passes automatically (exit 0)

### Requirement: Private repo thresholds

The system SHALL apply budget thresholds for private repos: $12/month at $0.006/min Linux 2-core ≈ 2.000 min.

#### Scenario: Private repo threshold

- **WHEN** the repository is private
- **THEN** the budget check applies the $12/month / ~2.000 min threshold

### Requirement: Aggregator strict verdict

The system SHALL have `governance-ci-budget-check` as a job in `stage7-testing-complete` aggregator (strict, no skips).

#### Scenario: Aggregator fails if budget check fails

- **WHEN** the `governance-ci-budget-check` job fails
- **THEN** the `stage7-testing-complete` aggregator fails (fail-closed)
