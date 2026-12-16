# Spec: infrastructure-drift

## Purpose

Nightly Terraform drift detection for Stage 6 Deploy Staging.

## Requirements

### Requirement: Drift detection runs nightly

The pipeline SHALL run `terraform plan -refresh-only -detailed-exitcode` on a nightly schedule (cron over `main`). Per-deploy drift check is out of scope unless explicitly justified and documented as an override.

#### Scenario: No drift

- **WHEN** `terraform plan -refresh-only -detailed-exitcode` exits 0
- **THEN** the pipeline marks the check as success

#### Scenario: Drift detected

- **WHEN** `terraform plan -refresh-only -detailed-exitcode` exits 2
- **THEN** the pipeline generates a drift report, blocks (default) or alerts (configurable via `DRIFT_MODE=alert`), and does not apply

#### Scenario: Error

- **WHEN** `terraform plan -refresh-only -detailed-exitcode` exits 1
- **THEN** the pipeline fails (error in plan execution)

### Requirement: Override mechanism

The pipeline SHALL support an override via `workflow_dispatch` input `override_drift=true`, gated by the repository permission GitHub already requires to dispatch the workflow (write access), with an audit log entry in the run summary.

#### Scenario: Override with audit log

- **WHEN** a user with write access triggers `workflow_dispatch` with `override_drift=true`
- **THEN** the gate passes and an audit log entry (actor, commit, run) is recorded

#### Scenario: No override

- **WHEN** no override is provided
- **THEN** the gate blocks (default) or alerts (configurable)

### Requirement: Evidence uploaded as artifact

Drift detection results SHALL be uploaded as an artifact (90 days retention, SARIF or JSON). Optional upload to Code Scanning.

#### Scenario: Artifact uploaded

- **WHEN** drift detection completes
- **THEN** the report is uploaded as an artifact with 90-day retention

### Requirement: Drift is a nightly control, not a deploy gate

Drift detection SHALL run as a nightly control and SHALL NOT be wired into the deploy pipeline: a deploy is never blocked by the nightly drift result. Unresolved drift stays visible as a red nightly run until it is resolved, until a maintainer applies the audited override, or until `DRIFT_MODE=alert` is configured.

#### Scenario: Unresolved drift stays red

- **WHEN** drift is detected (exit 2) and not resolved or overridden
- **THEN** the nightly run stays red and the report lists the drifted resources

#### Scenario: Deploy is not blocked

- **WHEN** a deploy runs while drift is unresolved
- **THEN** the deploy is not blocked by the drift result (the nightly gate is the control; per-deploy drift is out of scope)

### Requirement: Stale-state triage

Known stale-state drift patterns SHALL be documented. A baseline mechanism for known drift exceptions SHALL be provided.

#### Scenario: Known drift exception

- **WHEN** a known stale-state drift pattern is documented as an exception
- **THEN** the gate does not block on that specific drift

#### Scenario: Unknown drift

- **WHEN** an unknown drift is detected
- **THEN** the gate blocks (default) or alerts (configurable)
