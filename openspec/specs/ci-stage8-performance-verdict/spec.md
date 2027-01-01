# ci-stage8-performance-verdict Specification

## Purpose

Veredicto determinista de performance (perf-verdict.mjs) + run record (perf-run-record.json) compartido con Stage 9.

## Requirements

### Requirement: perf-verdict script

The system SHALL provide `scripts/ci/perf-verdict.mjs` that reads `summary.json` + thresholds + `baseline.json`
(+ warn-only/binding mode) and emits `perf-verdict.json` with sections load, spike, unexpected-429, Lighthouse*,
autoscaling* → PASS | FAIL | WARN-ONLY | N/A. Aborted run or missing summary → FAIL.

#### Scenario: all sections pass

- **WHEN** all sections pass their thresholds
- **THEN** perf-verdict.json reports PASS for each section

#### Scenario: aborted run

- **WHEN** the run is aborted or summary.json is missing
- **THEN** verdict is FAIL (fail-closed)

### Requirement: perf-run-record

The system SHALL produce `perf-run-record.json` (one per run, including soak and stress) with type, digest, commit,
version line, env, runner, date, verdict, SHA-256 of each file, SHA-256 of baseline.json used.

#### Scenario: record produced per run

- **WHEN** a performance run completes
- **THEN** a perf-run-record.json is produced with all required fields

### Requirement: spike tagged phases

The spike test SHALL use scenarios tagged by phase (base/burst/recovery) with comparison computed post-run
(not a k6 threshold).

#### Scenario: phases tagged

- **WHEN** the spike test runs
- **THEN** samples carry phase tags and the verdict compares them post-run

### Requirement: baseline.json versioned

`baseline.json` SHALL be versioned in the repo and changed only via PR (CODEOWNERS).

#### Scenario: baseline change via PR

- **WHEN** baseline.json changes
- **THEN** it goes through a PR (CODEOWNERS-protected)
