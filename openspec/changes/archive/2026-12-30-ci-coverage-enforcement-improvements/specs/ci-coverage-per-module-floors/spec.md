# Spec Delta — ci-coverage-per-module-floors

## Purpose

Add per-module coverage floors for the 15 ERP modules so that a module at 10% coverage is not hidden behind a module at 95%, using glob patterns in `.coverage-baseline.json` enforced by `check-coverage.mjs`.

## ADDED Requirements

### Requirement: Per-module floors SHALL be defined in baseline

`.coverage-baseline.json` SHALL include glob entries for each module in both workspaces (27 server modules in `apps/server/src/modules/`, 26 client modules in `apps/client/src/modules/`) with floors seeded at measured values.

#### Scenario: Module floors present in baseline

- **WHEN** the coverage baseline is validated
- **THEN** it SHALL contain glob entries for all modules (27 server + 26 client)
- **AND** each SHALL have statements/branches/functions/lines floors
- **Test:** Unit

### Requirement: check-coverage SHALL enforce per-module floors

`check-coverage.mjs` SHALL enforce per-module floors from the baseline, failing if any module drops below its floor.

#### Scenario: Module below floor fails

- **WHEN** a module's coverage drops below its baseline floor
- **THEN** `check-coverage.mjs` SHALL fail
- **AND** it SHALL name the module and metric
- **Test:** Integration

#### Scenario: All modules above floor passes

- **WHEN** all modules meet or exceed their baseline floors
- **THEN** `check-coverage.mjs` SHALL pass
- **Test:** Integration
