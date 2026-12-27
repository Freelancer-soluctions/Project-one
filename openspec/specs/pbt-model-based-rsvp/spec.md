# Spec Delta — pbt-model-based-rsvp

## Purpose

Define model-based Property-Based Testing for the Event RSVP state machine, using command sequences to verify that any sequence of register/confirm/waitlist/cancel operations produces consistent state between the SUT and a reference model.

## ADDED Requirements

### Requirement: RSVP state machine SHALL maintain transition consistency under any command sequence

For any sequence of RSVP commands (register, confirm, waitlist, cancel), the SUT state SHALL match the reference model state after each command.

#### Scenario: State consistency holds under random command sequences

- **WHEN** a random sequence of 1-50 RSVP commands is executed against the state machine
- **THEN** the SUT state SHALL match the reference model state after each command
- **AND** every transition SHALL be validated against `validTransitions` before execution
- **Test:** Unit

#### Scenario: Invalid transition is rejected

- **WHEN** a command attempts a transition not in `validTransitions`
- **THEN** the command SHALL be rejected by `canTransition`
- **AND** the state SHALL remain unchanged
- **Test:** Unit

### Requirement: RSVP commands SHALL be reversible

Canceling a registration SHALL make the user inactive (`CANCELLED`) and allow re-registration, which is the reversibility contract of `stateMachine.ts` (`CANCELLED -> CONFIRMED | WAITLIST`).

#### Scenario: Cancel returns the user to a re-registerable inactive state

- **WHEN** a register command is followed by a cancel command for the same user
- **THEN** the user's RSVP status SHALL be `CANCELLED` and a later register SHALL be allowed by `canTransition`
- **AND** `confirmedCount` SHALL decrement by 1 (if the registration was confirmed)
- **Test:** Unit

### Requirement: Model-based test SHALL shrink to minimal failing sequence

When a property fails, fast-check SHALL shrink the command sequence to the minimal sequence that reproduces the failure.

#### Scenario: Shrinking produces minimal counterexample

- **WHEN** a property fails on a command sequence
- **THEN** the reported counterexample SHALL be the minimal sequence that reproduces the failure
- **AND** the seed and path SHALL be included in the error message for reproducibility
- **Test:** Unit

### Requirement: Capacity invariant SHALL be verified at integration level when a DB-free seam exists

IF the RSVP service exposes capacity logic without a database dependency, THEN a model-based property SHALL verify `confirmedCount ≤ capacity` under any command sequence.

#### Scenario: Capacity invariant verified (conditional)

- **WHEN** task 5.2 confirms a DB-free seam for capacity logic
- **THEN** the model-based test SHALL include the capacity invariant property
- **AND** it SHALL fail if `confirmedCount` exceeds `capacity` at any point
- **Test:** Integration

#### Scenario: Capacity invariant deferred (no DB-free seam)

- **WHEN** task 5.2 finds no DB-free seam for capacity logic
- **THEN** the capacity invariant SHALL be deferred to a future change
- **AND** the transition consistency properties SHALL still be implemented
- **Test:** Unit
