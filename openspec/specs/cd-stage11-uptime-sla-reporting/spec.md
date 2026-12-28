# cd-stage11-uptime-sla-reporting Specification

## Purpose

Tracks uptime (99.9%) from real traffic and provides an external watchdog that alerts when the synthetic check stops running.

## Requirements

### Requirement: Uptime shall be tracked from real traffic

The system SHALL compute uptime from real ALB/Prometheus traffic (not synthetic alone).

#### Scenario: Uptime tracked

- **WHEN** Stage 11 is active
- **THEN** uptime percentage is available from real traffic

### Requirement: External watchdog shall alert on missed runs

An external watchdog SHALL alert when the synthetic check does not run within its tolerance window.

#### Scenario: Missed run

- **WHEN** the synthetic check misses its schedule beyond tolerance
- **THEN** the watchdog sends an alert

### Requirement: Provider choice shall be documented

The chosen watchdog provider SHALL be documented with its free-tier ToS verification.

#### Scenario: Provider documented

- **WHEN** the change is approved
- **THEN** provider and ToS verification are recorded
