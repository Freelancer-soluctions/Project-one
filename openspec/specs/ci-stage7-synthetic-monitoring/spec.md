# ci-stage7-synthetic-monitoring Specification

## Purpose

Workflow programado de Playwright @smoke contra producción con frecuencia dimensionada al presupuesto de CI.
Bloqueante desde día 1 (valida scaffolding/scripts). Activación productiva en Stage 11.

## Requirements

### Requirement: Synthetic monitoring workflow

The system SHALL have a scheduled workflow file for Playwright @smoke tests against production, created but
disabled (schedule commented, gate `if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'`) until Stage 11.

#### Scenario: Workflow file exists

- **WHEN** the change is implemented
- **THEN** the workflow file exists at `.github/workflows/synthetic-monitoring.yml` but is disabled

#### Scenario: Workflow is blocking (validation)

- **WHEN** the synthetic monitoring validation job runs in Stage 7
- **THEN** it verifies the workflow file exists, scripts are valid, and frequency policy is correct; if any fails, the
  Stage 7 testing stage fails (fail-closed)

#### Scenario: Workflow disabled until Stage 11

- **WHEN** reviewing the workflow file
- **THEN** the schedule is commented and the job has `if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'`

#### Scenario: Stage 11 activates

- **WHEN** Stage 11 runs
- **THEN** it uncomments the schedule and sets the env var to activate production cron

### Requirement: Frequency dimensioned to budget

The system SHALL run synthetic monitoring at a frequency that fits within the CI budget (e.g., every 6 hours ≈
600 min/month with ~5 min per run). Running every hour exceeds the plan. The budget verification is owned by
`ci-stage7-ci-budget-guard` (governance-ci-budget-check job).

#### Scenario: 6-hour frequency

- **WHEN** the synthetic monitoring workflow is configured
- **THEN** it runs every 6 hours (4 runs/day, ~120 runs/month, ~600 min/month)

#### Scenario: Hourly frequency exceeds budget

- **WHEN** the frequency is set to every hour
- **THEN** the `monitoring-synthetic-probe` job fails (24 runs/day × 30 days × 5 min = 3.600 min > 2.000 min budget)

### Requirement: Reuse @smoke tests

The system SHALL reuse the @smoke tests from the smoke suite (not duplicate tests).

#### Scenario: Tests reused

- **WHEN** the synthetic monitoring workflow runs
- **THEN** it uses the same @smoke tests as the smoke suite (no test duplication)

### Requirement: Checkly Hobby not for production

The system SHALL NOT use Checkly Hobby for production monitoring. Checkly Hobby terms do not cover the free plan
and the page describes it as "personal projects and learning".

#### Scenario: Checkly not used

- **WHEN** reviewing the synthetic monitoring implementation
- **THEN** Checkly Hobby is NOT used for production monitoring

#### Scenario: Checkly only with confirmation

- **WHEN** Checkly is desired for production
- **THEN** it requires written confirmation from Checkly or upgrade to Starter

### Requirement: Datadog Synthetics not viable without budget

The system SHALL NOT use Datadog Synthetics without budget. Official pricing: $12/1.000 browser and $5/10.000 API
annual; $18 and $7.20 on-demand, plus hosts/APM/logs separately.

#### Scenario: Datadog not used

- **WHEN** reviewing the synthetic monitoring implementation
- **THEN** Datadog Synthetics is NOT used (no budget available)

### Requirement: Activation gated on env var (schedule active, job gated)

The system SHALL keep the synthetic monitoring schedule block active (6 h cron) but gate the job on
`vars.SYNTHETIC_MONITORING_ENABLED == 'true'`, so no production runs occur until the env var is set (Stage 11).
Stage 7 validates scaffolding and scripts only.

#### Scenario: Stage 7 validates only

- **WHEN** Stage 7 runs
- **THEN** it validates the synthetic monitoring scripts and frequency policy; the schedule block is present but
  the job does not run in production unless the env var is enabled

#### Scenario: Stage 11 activates

- **WHEN** Stage 11 runs
- **THEN** it activates the production synthetic monitoring cron

### Requirement: Aggregator strict verdict

The system SHALL have `monitoring-synthetic-probe` as a job in `stage7-testing-complete` aggregator (strict, no skips).

#### Scenario: Aggregator fails if synthetic fails

- **WHEN** the `monitoring-synthetic-probe` job fails
- **THEN** the `stage7-testing-complete` aggregator fails (fail-closed)
