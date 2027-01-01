# cd-stage11-compute-validity Specification

## Purpose

Checks compute validity: node/AMI age ≤21 days (EKS Auto Mode) or patched AMI (managed); alerts on stale tasks.

## Requirements

### Requirement: Node/AMI age shall be checked

The system SHALL check node/AMI age ≤21 days (EKS Auto Mode) or patched AMI (managed node groups).

#### Scenario: Age checked

- **WHEN** the validity check runs
- **THEN** node/AMI age is evaluated against threshold

### Requirement: Task retirement events shall alert

Fargate task retirement events (AWS Health) SHALL trigger an alert.

#### Scenario: Retirement alerted

- **WHEN** a task retirement event occurs
- **THEN** an alert is fired

### Requirement: Standalone task lifetime shall be limited

Standalone tasks SHALL not live beyond a defined threshold.

#### Scenario: Lifetime checked

- **WHEN** the validity check runs
- **THEN** standalone task lifetime is evaluated
