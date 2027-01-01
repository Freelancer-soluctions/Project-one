# Spec Delta — ci-coverage-trend-history

## Purpose

Track coverage over time by appending totals to a versioned `coverage-history.json` in the monthly ratchet workflow, enabling trend visualization and proof that the ratchet rises.

## ADDED Requirements

### Requirement: Monthly ratchet SHALL append coverage totals to history

The `coverage-ratchet-monthly.yml` workflow SHALL append `{date, client, server}` totals to `reports/coverage-history.json` and commit via bot PR (existing pattern).

#### Scenario: History appended on monthly run

- **WHEN** the monthly ratchet workflow runs
- **THEN** it SHALL append a new entry with date and per-workspace coverage totals
- **AND** it SHALL commit the updated file via bot PR
- **Test:** Integration

#### Scenario: History file missing fails gracefully

- **WHEN** the coverage history file is missing or corrupt
- **THEN** the append script SHALL fail with a clear error
- **Test:** Unit

### Requirement: Coverage badge SHALL reflect latest history entry

A Shields.io dynamic JSON badge SHALL read from `coverage-history.json` to display current coverage.

#### Scenario: Badge displays current coverage

- **WHEN** the badge URL is fetched
- **THEN** it SHALL display the latest coverage percentage from history
- **Test:** Contract
