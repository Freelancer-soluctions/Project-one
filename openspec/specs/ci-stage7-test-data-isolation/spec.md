# ci-stage7-test-data-isolation Specification

## Purpose

Fixtures de datos de prueba aislados para Stage 7: usuario/tenant dedicado, datos creados y limpiados por el propio
test, sin compartir con UAT manual. Reutilizable por regresión E2E, smoke y synthetic monitoring.

## Requirements

### Requirement: Dedicated test tenant

The system SHALL provide a dedicated test user/tenant for Stage 7 E2E tests, separate from UAT manual test data.

#### Scenario: Test tenant exists

- **WHEN** the Stage 7 E2E tests run
- **THEN** they use a dedicated test user/tenant, not shared with UAT

#### Scenario: Test tenant isolation

- **WHEN** two test runs execute concurrently
- **THEN** each run uses its own isolated test tenant (unique IDs)

### Requirement: Data creation and cleanup by test

The system SHALL create and clean up test data within the test itself. No test data SHALL persist after the test completes.

#### Scenario: Data created by test

- **WHEN** a test needs data
- **THEN** the test creates the data using fixtures (not relying on pre-existing seed data)

#### Scenario: Data cleaned up after test

- **WHEN** a test completes (pass or fail)
- **THEN** all test data created during the run is cleaned up (teardown in afterEach/afterAll)

#### Scenario: No orphaned data

- **WHEN** a test fails mid-execution
- **THEN** the teardown still runs and cleans up partial data

### Requirement: No shared data with UAT

The system SHALL NOT share test data between automated E2E tests and UAT manual tests.

#### Scenario: UAT data separate

- **WHEN** UAT manual tests run
- **THEN** they use separate data from automated E2E tests

### Requirement: Fixtures reusable across test types

The system SHALL provide reusable fixtures consumable by regression, smoke, and synthetic monitoring tests.

#### Scenario: Fixture reuse

- **WHEN** smoke tests need test data
- **THEN** they use the same fixtures as regression tests

### Requirement: Aggregator strict verdict

The system SHALL have `testing-test-data-fixture` as a job in `stage7-testing-complete` aggregator (strict, no skips).

#### Scenario: Aggregator fails if fixture fails

- **WHEN** the `testing-test-data-fixture` job fails
- **THEN** the `stage7-testing-complete` aggregator fails (fail-closed)
