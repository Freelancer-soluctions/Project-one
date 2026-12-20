# Spec Delta

## Purpose

Provides ERP process-health KPI dashboards (counters, no PII) excluding smoke traffic.

## ADDED Requirements

### Requirement: Process-health KPIs shall be defined

The system SHALL expose ERP process-health counters (no personal data) as KPIs.

#### Scenario: KPIs available

- **WHEN** Stage 11 is active
- **THEN** process-health KPIs are available in Grafana

### Requirement: Smoke traffic shall be excluded from KPIs

Smoke-marked traffic SHALL be excluded from business KPIs.

#### Scenario: Smoke excluded

- **WHEN** a request carries the smoke marker
- **THEN** it is not counted in business KPIs
