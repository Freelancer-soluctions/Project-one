# Spec Delta — ci-narrow-container-reuse

## Purpose

Enable local container reuse via Testcontainers `withReuse()` gated to non-CI environments for faster developer iteration.

## ADDED Requirements

### Requirement: Local narrow runs SHALL support container reuse

When `CI` is not set, globalSetup SHALL use `withReuse()` for the PostgreSQL container.

#### Scenario: Reuse in local dev

- **WHEN** a developer runs narrow tests locally (CI not set)
- **THEN** the PostgreSQL container SHALL be reused across runs
- **AND** startup time SHALL be reduced
- **Test:** Integration

### Requirement: Reuse SHALL be disabled in CI

Container reuse SHALL be disabled in CI to prevent state leakage.

#### Scenario: No reuse in CI

- **WHEN** narrow tests run in CI
- **THEN** container reuse SHALL be disabled
- **AND** each run SHALL start a fresh container
- **Test:** Unit
