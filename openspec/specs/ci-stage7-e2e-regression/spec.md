# ci-stage7-e2e-regression Specification

## Purpose

Job de regresión E2E completa en Stage 7 (post-deploy) con política de navegadores evidence-gated y evidencia
JUnit+traces como artifact. Complementa el subset @critical de Stage 4 (ci-e2e-ephemeral-critical) sin duplicarlo.
El presupuesto de CI y la aislación de datos de prueba se verifican en sus changes dedicados
(ci-stage7-ci-budget-guard y ci-stage7-test-data-isolation).

## Requirements

### Requirement: Full E2E regression job in Stage 7

The system SHALL have a `testing-e2e-regression` job in the Stage 7 (post-deploy) workflow that runs the complete
Playwright E2E regression suite against the deployed staging environment.

#### Scenario: Regression runs on merge to main

- **WHEN** a PR is merged to main
- **THEN** the `testing-e2e-regression` job executes the full Playwright E2E suite against the deployed staging environment

#### Scenario: Regression runs on nightly schedule

- **WHEN** the nightly cron triggers
- **THEN** the `testing-e2e-regression` job executes the full Playwright E2E suite

#### Scenario: Regression does not run on every PR

- **WHEN** a PR is opened or updated
- **THEN** the `testing-e2e-regression` job does NOT run (only @smoke runs per deploy)

### Requirement: Playwright single framework policy

The system SHALL use Playwright as the sole E2E testing framework. Cypress SHALL NOT be used as an alternative.

#### Scenario: No Cypress dependency

- **WHEN** the E2E regression job runs
- **THEN** only Playwright is used for browser automation

### Requirement: Browser policy evidence-gated

The system SHALL always run Chromium in the E2E regression. Firefox and WebKit SHALL only be added when evidence
exists (analytics above a defined threshold or contractual requirement).

#### Scenario: Chromium always runs

- **WHEN** the E2E regression job executes
- **THEN** the Chromium project is always included

#### Scenario: Firefox only with evidence

- **WHEN** no analytics or contractual evidence for Firefox exists
- **THEN** the Firefox project is NOT included

#### Scenario: WebKit is not Safari

- **WHEN** WebKit is included
- **THEN** the system documents that Playwright WebKit does NOT certify Safari (branded); real Safari requires manual
  testing or real devices

### Requirement: Evidence as artifact

The system SHALL produce JUnit report and Playwright traces as artifacts for the Acceptance record.

#### Scenario: JUnit report uploaded

- **WHEN** the E2E regression job completes
- **THEN** a JUnit XML report is uploaded as a workflow artifact

#### Scenario: Traces uploaded on failure

- **WHEN** the E2E regression tests fail
- **THEN** Playwright traces are uploaded as a workflow artifact

### Requirement: Aggregator strict verdict

The system SHALL have a `stage7-testing-complete` aggregator that is strict (no skips authorized) and includes
`testing-e2e-regression` in its needs.

#### Scenario: Aggregator fails if regression fails

- **WHEN** the `testing-e2e-regression` job fails
- **THEN** the `stage7-testing-complete` aggregator fails (fail-closed)
