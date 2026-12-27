# Spec Delta — pbt-generator-health

## Purpose

Guard against silent generator collapse in Property-Based Tests by asserting that domain generators produce a balanced distribution of accepted and rejected values, using fast-check statistics and sampling utilities.

## ADDED Requirements

### Requirement: Domain generators with filters SHALL have distribution assertions

Every domain property test generator that uses `fc.filter`, `fc.pre`, or conditional logic SHALL include a companion assertion that verifies the generator produces a balanced split between accepted and rejected values.

#### Scenario: Generator produces balanced accepted/rejected split

- **WHEN** a domain property test with filtering runs
- **THEN** the generator SHALL produce at least 15% accepted values and at least 15% rejected values
- **AND** the test SHALL fail if the generator collapses to a single outcome
- **Test:** Unit

#### Scenario: Generator collapse detected

- **WHEN** a generator produces >85% of a single outcome
- **THEN** the companion assertion SHALL fail
- **AND** the failure SHALL include the actual distribution
- **Test:** Unit

### Requirement: fc.statistics SHALL be used for generator health checks

Property test files with filtered generators SHALL use `fc.statistics` to verify that generators exercise both the accepted and rejected branches of the SUT. The statistics table SHOULD be captured to the CI job summary when a custom logger is configured.

#### Scenario: Statistics captured in test

- **WHEN** a property test with `fc.statistics` runs
- **THEN** the statistics table SHALL be logged to console
- **AND** a collapse (single outcome >85%) SHALL fail the test
- **Test:** Unit
