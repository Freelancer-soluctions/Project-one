# cd-stage11-rum-core-web-vitals Specification

## Purpose

Integrates Core Web Vitals RUM for the frontend using Grafana Faro with privacy defaults, conditionally activated.

## Requirements

### Requirement: RUM shall be conditionally activated

RUM SHALL activate only when FRONTEND_ENABLED is true; otherwise the job is conditionally skipped.

#### Scenario: Frontend enabled

- **WHEN** FRONTEND_ENABLED=true
- **THEN** RUM collects Core Web Vitals

#### Scenario: Frontend disabled

- **WHEN** FRONTEND_ENABLED=false
- **THEN** RUM job is skipped (not failed)

### Requirement: Privacy defaults shall be enforced

The system SHALL collect no PII and no cookies by default; consent SHALL be required if user meta is added.

#### Scenario: Default privacy

- **WHEN** RUM is active
- **THEN** no PII or cookies are collected without explicit consent

### Requirement: Free-tier quota shall be respected

RUM usage SHALL stay within Grafana Faro free tier (50k sessions), subject to verification of the actual quota (unverified-pending-confirmation).

#### Scenario: Within quota

- **WHEN** RUM runs
- **THEN** session count stays under the verified free-tier limit
