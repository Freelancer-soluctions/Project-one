# Spec Delta

## Purpose

Provides dead-man's switch for scheduled jobs via free heartbeat tools.

## ADDED Requirements

### Requirement: Heartbeat tool shall be provisioned

The system SHALL provision one free heartbeat tool (Healthchecks.io, Better Stack, or Cronitor).

#### Scenario: Tool provisioned

- **WHEN** Stage 11 is activated
- **THEN** heartbeat checks are configured

### Requirement: Scheduled workflows shall ping on completion

Each scheduled workflow SHALL ping the heartbeat tool on completion.

#### Scenario: Ping sent

- **WHEN** a scheduled workflow completes
- **THEN** a ping is sent to the heartbeat tool

### Requirement: Missing ping shall alert

If a ping is missing beyond the grace period, an alert SHALL fire.

#### Scenario: Dead-man triggered

- **WHEN** a ping is missing beyond grace
- **THEN** an alert is fired
