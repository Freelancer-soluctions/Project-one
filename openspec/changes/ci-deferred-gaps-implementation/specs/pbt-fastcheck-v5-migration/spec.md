# Spec Delta — pbt-fastcheck-v5-migration

## Purpose

Migrate from fast-check 4.10.2 to 5.0.0 (ESM-only, asyncProperty dropped, plugins, Node ≥22.12) using the v5/preUpgrade codemod path.

## ADDED Requirements

### Requirement: fast-check SHALL be upgraded to 5.0.0

fast-check SHALL be upgraded from 4.10.2 to 5.0.0 following the migration guide (4.11 → preUpgrade codemod → 5.0).

#### Scenario: Migration completed

- **WHEN** the migration is complete
- **THEN** all property test files (14 files: 9 server + 5 client, glob `*.properties.unit.test.*`) SHALL use the v5 API (`property` merges async/sync, plugins for interruptAfterTimeLimit)
- **AND** `@fast-check/vitest` 0.6+ SHALL support the new version
- **AND** all PBT tests SHALL pass
- **Test:** Integration

#### Scenario: Migration failure aborts

- **WHEN** the codemod produces failing tests
- **THEN** the migration SHALL abort with a documented rollback plan
- **AND** the previous fast-check version SHALL be restored
- **Test:** Integration

#### Scenario: Migration failure aborts

- **WHEN** the codemod produces failing tests
- **THEN** the migration SHALL abort with a documented rollback plan
- **AND** the previous fast-check version SHALL be restored
- **Test:** Integration

### Requirement: ESM compatibility SHALL be verified

All property test files and setup files SHALL be compatible with ESM-only fast-check 5.0.

#### Scenario: ESM imports work

- **WHEN** property tests run under fast-check 5.0
- **THEN** all imports SHALL resolve correctly
- **AND** no CJS require() SHALL be used for fast-check
- **Test:** Unit
