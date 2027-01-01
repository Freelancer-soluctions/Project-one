# cd-stage9-waiver-expiry Specification

## Purpose

TBD - created by archiving change cd-stage9-waiver-expiry. Update Purpose after archive.

## Requirements

### Requirement: Expired waiver blocks

A waiver with a past expiry date MUST block the Stage 9 gate (fail-closed).

#### Scenario: Expired waiver -> block

- WHEN a waiver expiry date is in the past
- THEN the gate fails.

#### Scenario: Valid waiver -> pass

- WHEN all waivers are within their validity period
- THEN the waiver check passes.
