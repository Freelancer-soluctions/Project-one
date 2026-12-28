# cd-stage11-status-page Specification

## Purpose

Deploys a free self-hosted status page for incident communication.

## Requirements

### Requirement: Free status page shall be deployed

The system SHALL deploy one free self-hosted status page (Uptime Kuma, OpenStatus, Upptime, Kener, or Gatus).

#### Scenario: Status page live

- **WHEN** Stage 11 is activated
- **THEN** the status page is accessible and shows component status

### Requirement: Incident comms shall be supported

The status page SHALL support incident announcements and subscriber notifications.

#### Scenario: Incident announced

- **WHEN** an incident is declared
- **THEN** it can be announced on the status page
