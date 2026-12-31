# Spec Delta — tia-quarantine-filter

## Purpose

Filter quarantined tests from the injection set before counting, ensuring metric integrity of `injected=N`.

## ADDED Requirements

### Requirement: Injected tests SHALL be filtered against quarantine

Before writing `tia-selection.json`, injected test files SHALL be filtered against the same globs derived from `.github/flaky-quarantine.yml`.

#### Scenario: Quarantined tests filtered

- **WHEN** tia-select writes tia-selection.json
- **THEN** injected files matching quarantine globs SHALL be excluded
- **AND** the `injected` count SHALL reflect only non-quarantined files
- **Test:** Unit

### Requirement: Quarantine filter SHALL be logged

The number of filtered quarantined tests SHALL be logged for transparency.

#### Scenario: Filter count logged

- **WHEN** quarantined tests are filtered
- **THEN** the count SHALL be logged to stderr
- **Test:** Unit

#### Scenario: No quarantine entries

- **WHEN** `.github/flaky-quarantine.yml` has no entries
- **THEN** no tests SHALL be filtered
- **AND** `injected` count SHALL equal the raw injection count
- **Test:** Unit
