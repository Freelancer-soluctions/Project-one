# Spec Delta — ci-narrow-image-cache

## Purpose

Pre-pull Testcontainers images in CI and cache Docker layers to reduce narrow integration startup time.

## ADDED Requirements

### Requirement: Narrow CI job SHALL pre-pull Testcontainers images

The `test-integration-narrow` job SHALL pre-pull `postgres:16-alpine` and `testcontainers/ryuk` before running tests.

#### Scenario: Images pre-pulled

- **WHEN** the narrow integration job runs
- **THEN** `docker pull postgres:16-alpine` and `docker pull testcontainers/ryuk` SHALL execute before tests
- **AND** startup time SHALL be reduced
- **Test:** Integration

#### Scenario: Pre-pull failure does not break job

- **WHEN** image pre-pull fails (network error)
- **THEN** the job SHALL still attempt to run tests (Testcontainers will pull)
- **AND** the failure SHALL be logged as warning
- **Test:** Integration
