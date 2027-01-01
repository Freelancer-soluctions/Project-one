# cd-stage11-auto-remediation-ecs Specification

## Purpose

Ensures ECS auto-remediation is correctly configured and adds crash-loop alerting plus assisted actions.

## Requirements

### Requirement: Container health check shall be declared

The task definition SHALL declare a container healthCheck.

#### Scenario: Health check present

- **WHEN** the task definition is applied
- **THEN** container healthCheck is configured

### Requirement: ALB target group health check shall be configured

The ALB target group SHALL have a health check configured.

#### Scenario: TG health check present

- **WHEN** infra is provisioned
- **THEN** ALB target group health check is active

### Requirement: Crash-loop alert shall fire

The system SHALL alert when ECS task replacement churn exceeds a threshold.

#### Scenario: Crash loop detected

- **WHEN** task replacement rate exceeds threshold
- **THEN** an alert is fired to incident response

### Requirement: Assisted actions shall be auditable

Assisted actions (rollback, flag-off, force scale) SHALL be triggered via workflow_dispatch with audit trail.

#### Scenario: Assisted action executed

- **WHEN** an operator triggers an assisted action
- **THEN** the action runs with audit logging
