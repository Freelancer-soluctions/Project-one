# Spec - ci-stage8-soak-schedule

## ADDED Requirements

### Requirement: Soak test weekly/monthly or pre-release, <=6 h per job

Soak test MUST run weekly/monthly or pre-release, <=6 h per job (typical 2-8 h), with sustained average load.

#### Scenario: Duration cap

- WHEN a soak job exceeds 6 h
- THEN the job is split or fails.

### Requirement: Memory (working set) gate after warmup + p95/error drift

The soak gate MUST check memory working-set drift after warmup and p95/error drift.

#### Scenario: Memory drift detected

- WHEN working set grows beyond the derived threshold after warmup
- THEN the gate fails.

### Requirement: Stage 9 requires a recent soak on the same version line

Stage 9 MUST consume the last soak date (same version line) as a precondition.

#### Scenario: Stale soak blocks Stage 9

- WHEN no recent soak exists for the release candidate version line
- THEN the Stage 9 performance gate fails.
