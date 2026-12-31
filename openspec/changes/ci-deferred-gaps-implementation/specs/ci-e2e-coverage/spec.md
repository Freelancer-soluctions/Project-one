# Spec Delta — ci-e2e-coverage

## Purpose

Collect JavaScript coverage from Playwright E2E tests using `page.coverage.startJSCoverage()` / `stopJSCoverage()`, convert via `v8-to-istanbul`, and merge into lcov for Sonar/Codecov consumption.

## ADDED Requirements

### Requirement: E2E tests SHALL collect JS coverage

Playwright E2E tests SHALL collect JavaScript coverage via the V8 coverage API and produce an lcov report.

#### Scenario: E2E coverage collected

- **WHEN** E2E tests run in CI
- **THEN** `page.coverage.startJSCoverage()` and `stopJSCoverage()` SHALL be called per test
- **AND** the output SHALL be converted to lcov via `v8-to-istanbul`
- **Test:** E2E

#### Scenario: Coverage collection failure is reported

- **WHEN** coverage collection fails during an E2E test
- **THEN** the test SHALL fail with a clear error
- **AND** the remaining tests SHALL still run
- **Test:** E2E

### Requirement: E2E coverage SHALL be merged into lcov

E2E coverage SHALL be merged with unit/integration lcov for Sonar consumption.

#### Scenario: lcov merged

- **WHEN** E2E coverage is collected
- **THEN** it SHALL be merged into the final lcov report uploaded to Sonar
- **AND** it SHALL be uploaded as a separate artifact for traceability
- **Test:** Integration

#### Scenario: Missing E2E coverage artifact fails

- **WHEN** E2E coverage artifact is missing
- **THEN** the Sonar upload SHALL fail with a clear error
- **Test:** Integration
