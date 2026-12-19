# Spec - cd-stage9-waiver-expiry

## ADDED Requirements

### Requirement: Expired waiver blocks

A waiver with a past expiry date MUST block the Stage 9 gate (fail-closed).

#### Scenario: Expired waiver -> block

- WHEN a waiver expiry date is in the past
- THEN the gate fails.

#### Scenario: Valid waiver -> pass

- WHEN all waivers are within their validity period
- THEN the waiver check passes.
