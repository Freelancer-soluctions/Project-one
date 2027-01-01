# Spec Delta — smart-ordering-seed-coverage

## Purpose

Improve order-dependence detection by running multiple seeds per audit and confirming reproducibility with a same-seed rerun.

## ADDED Requirements

### Requirement: Order-dependence audit SHALL run multiple seeds

The weekly order-dependence audit SHALL run at least 3 different seeds (matrix fanout).

#### Scenario: Multiple seeds run

- **WHEN** the order-dependence audit runs
- **THEN** at least 3 different seeds SHALL be used
- **AND** each seed SHALL produce a deterministic permutation
- **Test:** Integration

### Requirement: Failing permutation SHALL be confirmed with same seed

When a permutation fails, the audit SHALL rerun with the same seed to distinguish order-dependence from flakiness.

#### Scenario: Confirmation rerun distinguishes flaky from order-dependent

- **WHEN** a permutation fails
- **THEN** a rerun with the same seed SHALL execute
- **AND** if the rerun passes → flaky (send to flaky triage)
- **AND** if the rerun fails → order-dependent (flag as today)
- **Test:** Integration
