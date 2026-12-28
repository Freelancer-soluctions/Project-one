# cd-stage11-incident-response-alerting Specification

## Purpose

Provisions free-tier incident response and on-call alerting with runbooks and severity classification.

## Requirements

### Requirement: Free-tier incident response tool shall be provisioned

The system SHALL provision one free-tier incident response tool (JSM Free, PagerDuty Free, or Grafana IRM Free) with on-call schedule and escalation policy.

#### Scenario: Tool provisioned

- **WHEN** Stage 11 is activated
- **THEN** on-call schedule and escalation policy are active

### Requirement: CloudWatch alerts shall notify the on-call tool

CloudWatch alarms SHALL notify the chosen on-call tool via SNS.

#### Scenario: Notification delivered

- **WHEN** a CloudWatch alarm fires
- **THEN** an on-call notification is delivered

### Requirement: Runbook shall exist per alert

Each MONITORING alert (burn-rate, Falco, uptime, crash loop) SHALL have a runbook with escalation steps.

#### Scenario: Runbook available

- **WHEN** an alert fires
- **THEN** the corresponding runbook is referenced

### Requirement: Severity classification shall be defined

The system SHALL define SEV1-SEV4 with impact criteria (users, data, SLO).

#### Scenario: Severities defined

- **WHEN** an incident is declared
- **THEN** a severity level is assigned per criteria

### Requirement: Incident roles shall be defined

The system SHALL define roles: Incident Commander, Comunicaciones, Operaciones.

#### Scenario: Roles defined

- **WHEN** an incident is declared
- **THEN** roles are assigned per the runbook

### Requirement: SMS paging decision for Colombia shall be documented

The system SHALL document the SMS paging decision for Colombia (Grafana IRM excludes Colombia SMS on Free → use JSM/PagerDuty or push/email/Slack).

#### Scenario: Decision documented

- **WHEN** the change is approved
- **THEN** the SMS paging decision and rationale are recorded
