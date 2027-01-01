# Spec Delta — ci-narrow-tia

## Purpose

Enable Test Impact Analysis for narrow integration tests when the suite reaches 8+ files, using tia-select.mjs.

## ADDED Requirements

### Requirement: Narrow TIA SHALL be available when suite grows

A `test:narrow:changed` script SHALL use `tia-select.mjs` to run only affected narrow tests.

#### Scenario: TIA runs affected narrow tests

- **WHEN** `test:narrow:changed` runs
- **THEN** only narrow tests affected by the diff SHALL execute
- **AND** it SHALL fall back to full suite if 0 tests matched (fail-open)
- **Test:** Integration

#### Scenario: TIA with no changes runs nothing

- **WHEN** no narrow test files are affected by the diff
- **THEN** TIA SHALL fall back to full suite
- **AND** it SHALL NOT skip all tests
- **Test:** Integration

### Requirement: TIA SHALL be documented as conditional

The narrow TIA script SHALL be documented as conditional (activate when suite ≥8 files).

#### Scenario: Conditional documented

- **WHEN** a developer reviews the narrow testing docs
- **THEN** they SHALL find the condition for activating TIA
- **Test:** Unit
