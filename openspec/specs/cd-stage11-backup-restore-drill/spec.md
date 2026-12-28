# cd-stage11-backup-restore-drill Specification

## Purpose

Defines RPO/RTO backup & restore drill using AWS-native snapshots with RTO measurement.

## Requirements

### Requirement: RPO and RTO shall be declared

The system SHALL declare RPO and RTO for critical data.

#### Scenario: RPO/RTO declared

- **WHEN** Stage 11 is activated
- **THEN** RPO and RTO values are documented

### Requirement: Restore drill shall be executable

A restore drill SHALL restore from AWS-native snapshots to an ephemeral env and measure RTO.

#### Scenario: Drill executed

- **WHEN** the drill runs
- **THEN** restore completes and RTO is measured + recorded as evidence
