# Spec Delta — pbt-mutation-coordination

## Purpose

Define the policy for coordinating Property-Based Testing runs with Stryker mutation testing, ensuring that mutation jobs use an explicit and documented `PBT_NUMRUNS` value that balances mutant kill-rate against runtime cost.

## ADDED Requirements

### Requirement: Mutation jobs SHALL set PBT_NUMRUNS explicitly

Mutation testing jobs that execute property test files SHALL set the `PBT_NUMRUNS` environment variable to an explicit value (not rely on the default of 1000). This applies to both `coverage-mutation-nightly.yml` and `mutation-pr.yml`.

#### Scenario: PBT_NUMRUNS set in mutation workflow

- **WHEN** a Stryker mutation job runs in CI
- **THEN** the `PBT_NUMRUNS` environment variable SHALL be explicitly set
- **AND** the value SHALL be documented with a comment explaining the trade-off
- **Test:** Unit

#### Scenario: PBT_NUMRUNS unset fails validation

- **WHEN** a mutation job runs without `PBT_NUMRUNS` set
- **THEN** the property tests SHALL use the CI default of 1000 runs per mutant
- **AND** the job SHALL be flagged for review
- **Test:** Unit

### Requirement: Mutation workflow SHALL document the PBT_NUMRUNS trade-off

The mutation workflow SHALL include a comment documenting why the chosen `PBT_NUMRUNS` value balances mutant kill-rate against runtime cost.

#### Scenario: Trade-off documented

- **WHEN** a developer reviews the mutation workflow
- **THEN** they SHALL find a comment explaining the `PBT_NUMRUNS` value and its impact on mutant kill-rate vs runtime
- **Test:** Unit
