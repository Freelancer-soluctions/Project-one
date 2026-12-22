# Spec Delta

## Purpose

Defines PR diff-scoped mutation testing (advisory, 3-8 min, never full sweep).

## ADDED Requirements

### Requirement: PR diff-scoped mutation shall run

The system SHALL run mutation testing scoped to the PR diff (`--mutate file:lines` + `--incremental --force`).

#### Scenario: PR run

- **WHEN** a pull request is opened/updated
- **THEN** a diff-scoped mutation run executes (3-8 min)

### Requirement: PR mutation shall be advisory

The PR mutation run SHALL be advisory (never a merge gate).

#### Scenario: Advisory

- **WHEN** the run completes
- **THEN** results are reported but do not block merge

### Requirement: PR mutation results shall be reported with survivor cap

The system SHALL report mutation results (PR comment or job summary) with a cap on survivors (max N).

#### Scenario: Results reported

- **WHEN** the run completes
- **THEN** results are reported with at most N survivors

### Requirement: Empty mutate set shall be handled

If the PR diff yields no mutable files (docs/client-only), the run SHALL skip gracefully (no error).

#### Scenario: Empty set

- **WHEN** no mutable files in diff
- **THEN** the run skips without error
