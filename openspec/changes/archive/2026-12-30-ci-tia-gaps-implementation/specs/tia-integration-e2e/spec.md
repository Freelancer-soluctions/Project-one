# Spec Delta — tia-integration-e2e

## Purpose

Extend TIA to integration and narrow tests using tia-select.mjs, and evaluate E2E TIA (black-box path→spec mapping or --last-failed).

## ADDED Requirements

### Requirement: Integration TIA SHALL reuse tia-select

Integration tests SHALL use `tia-select.mjs` with `--config vitest.integration.config.js` for diff-scoped selection.

#### Scenario: Integration TIA runs

- **WHEN** integration TIA runs
- **THEN** it SHALL use tia-select.mjs with integration config
- **AND** it SHALL fall back to full suite if 0 tests matched
- **Test:** Integration

### Requirement: Narrow TIA SHALL be conditional

Narrow TIA SHALL activate only when the suite reaches 8+ files, using tia-select.mjs.

#### Scenario: Narrow TIA conditional

- **WHEN** narrow suite has ≥8 files
- **THEN** `test:narrow:changed` SHALL be available using tia-select.mjs
- **AND** it SHALL fall back to full suite if 0 tests matched
- **Test:** Integration

### Requirement: E2E TIA SHALL be evaluated

E2E test selection SHALL be evaluated (black-box path→spec mapping or Playwright --last-failed).

#### Scenario: E2E TIA evaluation documented

- **WHEN** the evaluation is complete
- **THEN** a decision SHALL be documented: adopt E2E TIA or use --last-failed only
- **Test:** Unit
