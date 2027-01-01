# Spec Delta — pbt-interrupt-timeout

## Purpose

Add `interruptAfterTimeLimit` plugin to async property tests to abort hung predicates after a deadline, preventing CI gate timeouts.

## ADDED Requirements

### Requirement: Async properties SHALL use interruptAfterTimeLimit

Async property tests SHALL use the `interruptAfterTimeLimit` plugin (v5) or equivalent timeout mechanism.

#### Scenario: Timeout aborts hung predicate

- **WHEN** an async property predicate exceeds the time limit
- **THEN** the test SHALL fail with the seed for reproducibility
- **AND** it SHALL NOT hang the CI gate
- **Test:** Integration

#### Scenario: Timeout not triggered passes normally

- **WHEN** an async property predicate completes within the time limit
- **THEN** the test SHALL pass normally
- **AND** no timeout error SHALL be reported
- **Test:** Integration

### Requirement: Timeout value SHALL be documented

The interrupt timeout value SHALL be documented in the property test file or setup.

#### Scenario: Timeout documented

- **WHEN** a developer reviews an async property test
- **THEN** they SHALL find the timeout value and its rationale
- **Test:** Unit
