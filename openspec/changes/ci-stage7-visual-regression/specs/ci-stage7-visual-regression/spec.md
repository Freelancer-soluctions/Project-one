# Spec Delta

## Purpose

Visual Regression post-deploy (Playwright toHaveScreenshot, solo frontend, baseline propia de staging, condicional).
Advisory en fase 1 (calibración), promovible a bloqueante o eliminable.

## ADDED Requirements

### Requirement: Visual regression job in Stage 7

The system SHALL have a `quality-visual-regression` job in the Stage 7 (post-deploy) workflow that runs
Playwright toHaveScreenshot against key pages of the deployed frontend.

#### Scenario: Job exists

- **WHEN** the Stage 7 workflow runs
- **THEN** the `quality-visual-regression` job executes

#### Scenario: Job is advisory (phase 1)

- **WHEN** the visual regression job runs
- **THEN** it reports differences but does NOT block (advisory, until maxDiffPixels is calibrated)

#### Scenario: Job is conditional

- **WHEN** staging cannot have deterministic data
- **THEN** the job is removed and visual regression stays in Stage 4 only

### Requirement: Staging baseline (separate from Stage 4)

The system SHALL use a dedicated baseline for staging, separate from the Stage 4 (PR-level) baseline.

#### Scenario: Separate baseline

- **WHEN** the visual regression job runs
- **THEN** it uses `e2e/visual-baseline-staging/` (not the Stage 4 baseline)

### Requirement: Deterministic data precondition

The system SHALL verify that staging has deterministic data (seed executed, clock fixed, dynamic regions masked)
before running visual regression.

#### Scenario: Precondition met

- **WHEN** the precondition is met (seed + clock + mask)
- **THEN** the visual regression runs

#### Scenario: Precondition not met

- **WHEN** the precondition is NOT met
- **THEN** the job still runs but reports ADVISORY (continue-on-error: true) — no false failures
- **AND** the result is visible in the job summary but does not fail the aggregator

### Requirement: Playwright toHaveScreenshot (no third-party)

The system SHALL use Playwright toHaveScreenshot for visual comparison. No Chromatic/Percy (third-party
upload of staging captures).

#### Scenario: Self-hosted comparison

- **WHEN** the visual regression runs
- **THEN** it uses Playwright toHaveScreenshot (no third-party upload)

### Requirement: Aggregator membership

The system SHALL add `quality-visual-regression` to `stage7-quality-complete` aggregator needs (hosted by
`ci-stage7-a11y-audit`).

#### Scenario: Job in aggregator

- **WHEN** the change is implemented
- **THEN** `quality-visual-regression` is added to `stage7-quality-complete` needs
