# Spec Delta

## Purpose

Smoke Suite de flujos críticos de usuario en Stage 7: tests etiquetados @smoke que corren como fail-fast antes de
la regresión completa. Distinto del Deployment Smoke Test de Stage 6 (health/digest/migraciones).

## ADDED Requirements

### Requirement: Smoke tests with @smoke tag

The system SHALL have tests tagged with @smoke in the Playwright suite that verify critical user journeys.

#### Scenario: Smoke tests exist

- **WHEN** the Playwright suite runs
- **THEN** tests tagged with @smoke are identifiable via `--grep @smoke`

#### Scenario: Smoke tests are critical journeys

- **WHEN** a smoke test runs
- **THEN** it verifies a critical user flow (login, checkout, etc.), not a deployment health check

### Requirement: Smoke runs first as fail-fast

The system SHALL run the smoke suite first (fail-fast) before the full E2E regression.

#### Scenario: Smoke runs before regression

- **WHEN** the Stage 7 testing workflow executes
- **THEN** the smoke suite runs first; if it fails, the regression does not run

#### Scenario: Smoke failure blocks stage

- **WHEN** any @smoke test fails
- **THEN** the Stage 7 testing stage fails (fail-closed)

### Requirement: Distinct from Stage 6 deployment smoke

The system SHALL distinguish between Stage 6 Deployment Smoke Test (health/digest/migrations) and Stage 7 Smoke
Suite (critical user journeys).

#### Scenario: No duplication with Stage 6

- **WHEN** reviewing the pipeline
- **THEN** Stage 6 smoke tests (health checks) and Stage 7 smoke tests (user journeys) are separate jobs

### Requirement: Smoke suite bounded

The system SHALL keep the smoke suite bounded (target: < 5 minutes) to ensure fast feedback.

#### Scenario: Smoke suite duration

- **WHEN** the smoke suite runs
- **THEN** it completes in under 5 minutes

### Requirement: Aggregator strict verdict

The system SHALL have `testing-smoke-journeys` as a job in `stage7-testing-complete` aggregator (strict, no skips).

#### Scenario: Aggregator fails if smoke fails

- **WHEN** the `testing-smoke-journeys` job fails
- **THEN** the `stage7-testing-complete` aggregator fails (fail-closed)
