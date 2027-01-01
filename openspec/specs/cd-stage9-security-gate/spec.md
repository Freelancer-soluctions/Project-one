# cd-stage9-security-gate Specification

## Purpose

TBD - created by archiving change cd-stage9-security-gate. Update Purpose after archive.

## Requirements

### Requirement: Security gate consumes Stage 7 SECURITY artifacts (DAST + Prowler)

The Stage 9 security gate MUST download both DAST and Prowler artifacts from Stage 7 and emit a fail-closed verdict by severity threshold.

#### Scenario: Missing DAST artifact -> fail

- WHEN the DAST artifact is absent
- THEN the gate fails (fail-closed).

#### Scenario: Severity above threshold -> fail

- WHEN a finding exceeds the configured severity threshold
- THEN the gate fails.
