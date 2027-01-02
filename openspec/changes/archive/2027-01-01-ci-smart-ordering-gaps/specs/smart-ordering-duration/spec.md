# Spec Delta — smart-ordering-duration

## Purpose

Add duration as a tie-break dimension to the fail-first sequencer (longer tests first) and record duration in tia-history, matching Jest/Vitest default behavior.

## ADDED Requirements

### Requirement: Sequencer SHALL use duration as tie-break

The sequencer SHALL accept a `durations: Map<string, number>` parameter (built from history entries when available, or from `super.sort()` cache when no history). Missing duration values SHALL fall through to the path tie-break (not treated as 0).

After degraded and failure-count tiers, the sequencer SHALL sort by duration descending (longer tests first) before the path tie-break.

#### Scenario: Duration tie-break applied

- **WHEN** two files have the same failure count
- **THEN** the longer test SHALL run first
- **AND** the path tie-break SHALL only apply if durations are equal
- **Test:** Unit

#### Scenario: Missing duration falls through to path

- **WHEN** a file has no duration recorded (missing from history)
- **THEN** it SHALL fall through to the path tie-break
- **AND** it SHALL NOT be treated as duration 0
- **Test:** Unit

### Requirement: tia-history SHALL record duration

`tia-history.mjs` SHALL record the `duration` field (endTime - startTime) for each test file entry in the run (not just failed ones).

#### Scenario: Duration recorded

- **WHEN** tia-history records a run
- **THEN** each file entry SHALL include a `duration` field
- **AND** the value SHALL be the test file's wall-clock duration in ms
- **Test:** Unit

### Requirement: No-history fallback SHALL preserve degraded tier

When no history is available, the sequencer SHALL keep `orderSpecs` with the degraded tier (flaky/quarantine) and inject duration from `super.sort()` cache as an additional tie-break. It SHALL NOT delegate entirely to `super.sort()`.

#### Scenario: No history preserves degraded tier

- **WHEN** no history file exists
- **THEN** the sequencer SHALL apply the degraded tier (flaky/quarantine) first
- **AND** it SHALL use duration from `super.sort()` cache as tie-break
- **AND** it SHALL NOT promote flaky files
- **Test:** Unit

#### Scenario: No history with missing cache

- **WHEN** no history file exists and no cache is available
- **THEN** the sequencer SHALL fall back to path-ascending order
- **AND** the degraded tier SHALL still apply
- **Test:** Unit
