# Spec Delta

## Purpose

Formalizes and extends `coverage-mutation-testing`: non-round cron, skip-if-no-commits, force-full triggers, quarantine exclusion, alerting/triage, dry-run definition. Blocking rule unchanged (regression vs baseline, not absolute score) — already in base spec.

## MODIFIED Requirements

### Requirement: Mutation testing runs on a non-PR cadence

Mutation testing SHALL run on a scheduled cadence (not per-PR) due to cost, on a non-round minute offset from the nightly full suite to avoid contention. Blocking SHALL be by regression against a recorded baseline, not by an absolute score on first run. A missing baseline SHALL be recorded and the run SHALL exit successfully; a corrupt baseline SHALL fail with a distinct verdict; a missing report SHALL fail with a distinct tool-failure verdict, never as a regression. Weekly full-force run SHALL execute on Sunday to avoid incremental drift.

#### Scenario: Regression blocks

- **WHEN** the mutation score regresses beyond tolerance against the recorded baseline
- **THEN** the run fails
- **AND** surviving mutants are listed for triage

#### Scenario: Initial run records baseline

- **WHEN** no baseline exists or the baseline is marked unrecorded
- **THEN** the measured score is written to a proposed baseline artifact
- **AND** the run does not fail solely for being below an absolute threshold

#### Scenario: Corrupt baseline fails distinctly

- **WHEN** the baseline file exists but cannot be parsed or lacks a numeric score
- **THEN** the run fails with a baseline-corrupt verdict
- **AND** the failure is not reported as a score regression

#### Scenario: Tool failure is not a regression

- **WHEN** the mutation report is missing because the tool did not produce results
- **THEN** the run fails with a tool-failure verdict
- **AND** no regression is recorded

## ADDED Requirements

### Requirement: Incremental mode shall be used with cached baseline

The system SHALL use `--incremental` with cached `stryker-incremental.json` via `actions/cache`.

#### Scenario: Incremental run

- **WHEN** the nightly run fires
- **THEN** incremental mode is used with cached baseline

### Requirement: Full force run shall trigger on invalidation

The system SHALL force a full run (`--incremental --force`) when lockfile, Stryker config, Vitest config/version, or quarantine list changes, detected via `git diff --name-only <last-run-sha>..HEAD`.

#### Scenario: Force full on invalidation

- **WHEN** an invalidation trigger occurs
- **THEN** a full run is forced

### Requirement: Scope shall exclude generated code and noisy mutants

The system SHALL scope `mutate` to critical paths, excluding generated code (OpenAPI/Prisma), tests, config, and noisy mutants (`mutator.excludedMutations`).

#### Scenario: Scope applied

- **WHEN** the run executes
- **THEN** only critical paths are mutated

### Requirement: Quarantine list shall be excluded from mutation run

The system SHALL exclude quarantined tests (Stage 4 `ci-flaky-quarantine`) from the mutation run via `scripts/ci/quarantine-exclude.mjs`.

#### Scenario: Quarantine excluded

- **WHEN** the run executes
- **THEN** quarantined tests are excluded from mutation

### Requirement: Determinism shall be enforced

The system SHALL require a passing dry run (unit suite + Stryker dry-run) before mutation.

#### Scenario: Dry run passes

- **WHEN** the run starts
- **THEN** dry run passes before mutation begins

### Requirement: Skip if no new commits

The system SHALL skip the run if no new commits since last run (cached last-run SHA), pinging the dead-man's switch on skip.

#### Scenario: No new commits

- **WHEN** no commits since last run
- **THEN** the run is skipped (no cost) and heartbeat pings

### Requirement: Alerting shall distinguish tool failure from score drop

The system SHALL alert separately on tool failure (timeout/runner) vs score drop, and triage survivors in critical modules with an owner.

#### Scenario: Alerting

- **WHEN** the run completes
- **THEN** tool failures and score drops are routed to distinct channels with owner assignment
