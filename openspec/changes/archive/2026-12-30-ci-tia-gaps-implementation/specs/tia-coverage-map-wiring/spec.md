# Spec Delta — tia-coverage-map-wiring

## Purpose

Wire the existing coverage-map (persisted but unused) into tia-select phase 1 as a third union member, enabling coverage-based test selection.

## ADDED Requirements

### Requirement: Coverage-map SHALL be a third input to tia-select

Phase 1 of `tia-select.mjs` SHALL include tests whose recorded coverage includes any changed source file, alongside diff-based and history-injected tests.

#### Scenario: Coverage-selected tests included

- **WHEN** tia-select runs
- **THEN** it SHALL union: (a) vitest list --changed, (b) history-injected, (c) coverage-map-selected
- **AND** the union SHALL be deduplicated
- **Test:** Integration

### Requirement: Coverage-map miss SHALL degrade gracefully

If coverage-map is missing or stale, tia-select SHALL proceed with (a)+(b) only.

#### Scenario: Map miss degrades gracefully

- **WHEN** coverage-map is missing or unreadable
- **THEN** tia-select SHALL proceed with diff-based + history-injected only
- **AND** it SHALL log "map=miss"
- **Test:** Unit
