# Spec Delta — ci-coverage-integration-thresholds

## Purpose

Define blocking coverage thresholds for integration tests (currently advisory with `|| true`), so that integration coverage of money/stock/auth DAO paths has a floor.

## ADDED Requirements

### Requirement: Integration coverage thresholds SHALL be defined

Conservative integration coverage thresholds SHALL be added to the coverage policy (`.coverage-policy.json`) and enforced by `check-coverage.mjs --type integration`.

#### Scenario: Integration thresholds enforced

- **WHEN** integration coverage runs in CI
- **THEN** `check-coverage.mjs --type integration` SHALL enforce the defined thresholds
- **AND** the step SHALL NOT use `|| true` (blocking, not advisory)
- **Test:** Integration

### Requirement: Integration thresholds SHALL start conservative

Initial integration thresholds SHALL be set at measured value minus 5% to avoid false failures on first run.

#### Scenario: Conservative initial floors

- **WHEN** integration thresholds are first defined
- **THEN** they SHALL be set below the measured coverage (at least 5% headroom)
- **AND** they SHALL be ratcheted upward over time
- **Test:** Unit
