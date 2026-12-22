# Spec Delta

## Purpose

Defines periodic kill-switch drill (monthly staging, quarterly production game day) with attestation.

## ADDED Requirements

### Requirement: Monthly drill shall run in staging

A kill-switch drill SHALL run monthly in staging with timing and side-effect verification.

#### Scenario: Monthly drill

- **WHEN** the monthly schedule fires
- **THEN** the drill executes and records attestation

### Requirement: Quarterly game day shall run in production

A kill-switch game day SHALL run quarterly in production on a low-risk feature with an agreed stop condition.

#### Scenario: Game day

- **WHEN** the quarterly schedule fires
- **THEN** the game day executes with stop condition respected
