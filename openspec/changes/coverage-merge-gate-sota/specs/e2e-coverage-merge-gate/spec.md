# Spec Delta

## Purpose

Collects JavaScript coverage from the Playwright E2E suite (CDP → v8-to-istanbul → lcov), uploads it as a per-run artifact and validates/merges it into a consumable report, so that end-to-end coverage of real client-bundle paths has a verifiable gate instead of not existing.

## ADDED Requirements

### Requirement: E2E coverage collection

The E2E suite SHALL optionally collect JS coverage of the client bundle via Playwright's CDP coverage API (`page.coverage.startJSCoverage()`/`stopJSCoverage()`), converted to lcov through `v8-to-istanbul`. Collection SHALL be opt-in per test (a fixture/decorator), SHALL NOT alter test assertions or timing-sensitive flows, and SHALL be disabled by default in local runs (`npm run test:e2e` unchanged).

#### Scenario: Coverage-enabled E2E run

- **WHEN** the E2E job runs with coverage collection enabled
- **THEN** an lcov file covering the executed client-bundle sources is produced without changing any test's pass/fail verdict
- **Test:** E2E, Integration

#### Scenario: Local E2E unaffected

- **WHEN** a developer runs the E2E suite locally without the coverage flag
- **THEN** no coverage instrumentation runs and behavior is identical to today
- **Test:** E2E, Integration

### Requirement: E2E coverage artifact upload

Each E2E run SHALL upload its coverage output as an artifact (`coverage-e2e`, `if: always()`, retention ≥ 14 days) with a stable name, so the merged/gated report always has a single well-known input per run.

#### Scenario: Artifact present after E2E job

- **WHEN** the E2E job completes (success or failure)
- **THEN** the `coverage-e2e` artifact exists with the lcov output, or the job summary states explicitly that collection produced no data (never a silent absence)
- **Test:** E2E, Integration

### Requirement: E2E coverage merge gate

A fixed-name bridge SHALL validate presence of the E2E coverage input (missing → `::error::` + `exit 1`, same fail-closed spirit as the unit N=0 guard), merge lcov inputs when the E2E suite runs in more than one project/shard, and publish totals to the job step summary. The gate SHALL be advisory in this phase (D18-style: reported, never blocking PRs) with promotion to blocking as a separate, measured follow-up; the spec exists so the data path is enforced even while advisory.

#### Scenario: E2E coverage input missing

- **WHEN** the E2E bridge runs but no lcov input exists after download
- **THEN** the bridge emits `::error::` + `exit 1` (or an explicit "no data produced" verdict when collection was intentionally empty) — never a silent green with missing data
- **Test:** E2E, Integration

#### Scenario: Multi-project E2E lcov merged

- **WHEN** the E2E suite runs across 2 Playwright projects and produces 2 lcov files
- **THEN** the bridge merges them into a single lcov before publishing totals, and the summary states the number of inputs merged
- **Test:** E2E, Integration
