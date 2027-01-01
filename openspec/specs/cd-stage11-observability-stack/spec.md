# cd-stage11-observability-stack Specification

## Purpose

Establishes the Stage 11 observability stack (metrics, logs, traces) with Prometheus retention sized to the SLO window, providing the foundation for SLO alerting, RUM and CloudWatch alarms.

## Requirements

### Requirement: Observability stack shall be provisioned

The system SHALL provide a working observability stack (OpenTelemetry metrics/logs/traces, Prometheus, Grafana) reachable from the application.

#### Scenario: Stack available

- **WHEN** Stage 11 is activated
- **THEN** Prometheus scrapes application metrics and Grafana renders dashboards without error

### Requirement: Prometheus retention shall cover SLO window

Prometheus SHALL be configured with `--storage.tsdb.retention.time` >= 30d and `retention.size` as a disk safety net (80-85% of allocated disk).

#### Scenario: Retention sufficient

- **WHEN** retention is configured
- **THEN** burn-rate windows up to 3d resolve within retained data

### Requirement: Retention sizing shall be documented

The system SHALL document the retention sizing formula `seconds × samples/s × 1-2 bytes/sample`.

#### Scenario: Sizing documented

- **WHEN** operators size storage
- **THEN** the formula and byte-per-sample range are available in docs

### Requirement: Hosting decision shall be recorded

The change SHALL record the hosting decision (self-host vs Grafana Cloud Free) with its constraint (14d free retention < 30d SLO window).

#### Scenario: Decision recorded

- **WHEN** the change is approved
- **THEN** the hosting choice and its trade-offs are documented in design.md
