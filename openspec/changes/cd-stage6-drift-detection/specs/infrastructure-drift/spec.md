# Spec: infrastructure-drift (delta)

## ADDED Requirements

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

The pipeline SHALL support a maintainer override via `workflow_dispatch` input `override_drift=true` gated by maintainer permission, with an audit log entry.

#### Scenario: Override with audit log

- **WHEN** a maintainer triggers `workflow_dispatch` with `override_drift=true`
- **THEN** the gate passes and an audit log entry is recorded

#### Scenario: No override

- **WHEN** no override is provided
- **THEN** the gate blocks (default) or alerts (configurable)

### Requirement: Evidence uploaded as artifact

Drift detection results SHALL be uploaded as an artifact (90 days retention, SARIF or JSON). Optional upload to Code Scanning.

#### Scenario: Artifact uploaded

- **WHEN** drift detection completes
- **THEN** the report is uploaded as an artifact with 90-day retention

### Requirement: No apply if unresolved drift

The pipeline SHALL NOT apply infrastructure changes if unresolved drift is detected (exit code 2), unless explicitly overridden by a maintainer.

#### Scenario: Drift blocks apply

- **WHEN** drift is detected (exit 2) and not resolved or overridden
- **THEN** the apply step is blocked

#### Scenario: Drift resolved

- **WHEN** drift is resolved (state reconciled via `terraform apply` of the refresh, or manual state correction + re-run green)
- **THEN** the apply step proceeds

### Requirement: Stale-state triage

Known stale-state drift patterns SHALL be documented. A baseline mechanism for known drift exceptions SHALL be provided.

#### Scenario: Known drift exception

- **WHEN** a known stale-state drift pattern is documented as an exception
- **THEN** the gate does not block on that specific drift

#### Scenario: Unknown drift

- **WHEN** an unknown drift is detected
- **THEN** the gate blocks (default) or alerts (configurable)
