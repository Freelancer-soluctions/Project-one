# Spec Delta — tia-record-dependencies

## Purpose

Persist runtime test-to-code mapping via Vitest 5.1's `experimental.recordDependencies`, closing the "no mapping persistence" gap. Safe-by-construction: test files without records always run.

## ADDED Requirements

### Requirement: Vitest SHALL record dependencies

Both workspace Vitest configs SHALL enable `experimental.recordDependencies: true` so runtime-loaded files are persisted.

#### Scenario: Dependencies recorded

- **WHEN** tests run
- **THEN** `dependencies.json` SHALL be written to the cache directory
- **AND** it SHALL contain the files each test file loaded at runtime
- **Test:** Integration

### Requirement: Dependencies SHALL be persisted across CI runs

The `dependencies.json` file SHALL be cached between CI runs via `actions/cache`.

#### Scenario: Cache restored

- **WHEN** a CI run starts
- **THEN** `dependencies.json` SHALL be restored from cache if available
- **AND** selection SHALL use runtime records instead of static graph transform
- **Test:** Integration

### Requirement: Test files without records SHALL always run

Test files without a dependency record SHALL always be selected (safe fallback).

#### Scenario: New test always runs

- **WHEN** a new test file has no dependency record
- **THEN** it SHALL always be selected
- **AND** it SHALL NOT be skipped by TIA
- **Test:** Unit

#### Scenario: Cache miss degrades gracefully

- **WHEN** dependencies.json is missing or corrupt
- **THEN** tia-select SHALL fall back to static graph
- **AND** it SHALL log "recordDependencies=miss"
- **Test:** Unit
