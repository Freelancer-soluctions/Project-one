# cd-stage10-production-smoke Specification

## Purpose

cd-stage10-production-smoke implements the corresponding item of the DEPLOY/TESTING box (Stage 10) defined in docs/ci-cd/ci-cd-pipeline-empresarial.md.

## Requirements

### Requirement: Timing

The cd-stage10-production-smoke step SHALL smoke SHALL run after 100% promotion and CDN invalidation.

- Smoke SHALL run after 100% promotion and CDN invalidation.

#### Scenario: Timing

- WHEN run before 100%/CDN THEN the job fails (precondition).

### Requirement: Read-only

The cd-stage10-production-smoke step SHALL smoke SHALL use a dedicated read-only identity and run only read-only journeys (@smoke-prod).

- Smoke SHALL use a dedicated read-only identity and run only read-only journeys (@smoke-prod).

#### Scenario: Read-only

- WHEN a spec contains a write action THEN the static guard fails the job (fail-closed).

### Requirement: Marked traffic

The cd-stage10-production-smoke step SHALL smoke traffic SHALL be marked (header/User-Agent) to be excluded from business KPI and SLO (Stage 11).

- Smoke traffic SHALL be marked (header/User-Agent) to be excluded from business KPI and SLO (Stage 11).

#### Scenario: Marked traffic

- WHEN traffic is not marked THEN the job fails.

### Requirement: Timeout

The cd-stage10-production-smoke step SHALL total timeout SHALL be 2-5 min (to calibrate), fail-fast.

- Total timeout SHALL be 2-5 min (to calibrate), fail-fast.

#### Scenario: Timeout

- WHEN timeout is exceeded THEN the job fails.

### Requirement: Retries zero

The cd-stage10-production-smoke step SHALL retries SHALL be 0; a flaky test SHALL be recorded as a visible ADVERTENCIA, never silenced.

- Retries SHALL be 0; a flaky test SHALL be recorded as a visible ADVERTENCIA, never silenced.

#### Scenario: Retries zero

- WHEN a test is flaky THEN an ADVERTENCIA is recorded.

### Requirement: Evidence

The cd-stage10-production-smoke step SHALL evidence SHALL be JUnit + traces, referenced by the Deployment event record.

- Evidence SHALL be JUnit + traces, referenced by the Deployment event record.

#### Scenario: Evidence

- WHEN evidence is missing THEN the job fails.

### Requirement: Failure path

The cd-stage10-production-smoke step SHALL on failure, trigger Auto-rollback [FF] (blue-green: scaleDownDelaySeconds > smoke+CDN; canary: proven in staging) or roll-forward [F1] if rollback is unsafe.

- On failure, trigger Auto-rollback [FF] (blue-green: scaleDownDelaySeconds > smoke+CDN; canary: proven in staging) or roll-forward [F1] if rollback is unsafe.

#### Scenario: Failure path

- WHEN smoke fails THEN rollback [FF] or roll-forward [F1] is triggered.

### Requirement: Root wiring

The cd-stage10-production-smoke step SHALL the verdict SHALL reach deploy-production.needs via stage10-deploy-testing mode of the aggregator, with if: always() + explicit precondition (no cycle).

- The verdict SHALL reach deploy-production.needs via stage10-deploy-testing mode of the aggregator, with if: always() + explicit precondition (no cycle).

#### Scenario: Root wiring

- WHEN the mode is unregistered THEN the verdict does not reach the root.
