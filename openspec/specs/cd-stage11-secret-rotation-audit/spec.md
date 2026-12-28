# cd-stage11-secret-rotation-audit Specification

## Purpose

Audits secret rotation: verifies running ECS tasks started after last rotation and no long-lived CI credentials.

## Requirements

### Requirement: Secret inventory shall be maintained

The system SHALL maintain an inventory of secrets by class (DB, third-party tokens, deploy credentials) with max age and last rotation date.

#### Scenario: Inventory maintained

- **WHEN** Stage 11 is activated
- **THEN** secret inventory with max age and last rotation is available

### Requirement: Running tasks shall be verified post-rotation

Running ECS tasks SHALL be verified to have started after the last secret rotation; if not, a new deployment SHALL be forced.

#### Scenario: Tasks verified

- **WHEN** a rotation occurs
- **THEN** running tasks are checked and redeployed if stale

### Requirement: No long-lived CI credentials shall exist

The system SHALL verify no long-lived credentials exist in CI (OIDC, Stage 6).

#### Scenario: No long-lived creds

- **WHEN** the audit runs
- **THEN** no long-lived CI credentials are found
