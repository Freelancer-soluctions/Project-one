# Spec: data-masking-pipeline (delta)

## ADDED Requirements

### Requirement: Never unmasked production data

The pipeline SHALL never use real production data without masking. All data used in CI/CD testing, staging, or volume verification SHALL be either synthetic (generated) or masked (anonymized). Violation of this rule SHALL block the pipeline.

#### Scenario: Masked copy available

- **WHEN** a masked copy of production data exists and passes verification
- **THEN** the pipeline may use it for volume testing

#### Scenario: Masking verification fails

- **WHEN** the masking verification detects unmasked PII in the copy
- **THEN** the pipeline fails closed and does not use the copy

#### Scenario: No masked copy available

- **WHEN** no masked copy exists or is stale
- **THEN** the pipeline falls back to synthetic data (C10)

### Requirement: Masking rules

Masking rules SHALL be defined per column/role (declarative), referencing a PII column inventory and data dictionary. Every masking rule SHALL name the business rule (RN-xxx) it implements.

#### Scenario: Masking rule defined

- **WHEN** a column contains PII
- **THEN** a masking rule is defined for that column before any data is copied

#### Scenario: Masking rule missing

- **WHEN** a PII column has no masking rule
- **THEN** the pipeline fails closed (no data copied)

### Requirement: Refresh cadence

The masked copy SHALL be refreshed on a defined cadence (weekly default, configurable). Refresh SHALL be concurrency-controlled (one refresh at a time, advisory lock).

#### Scenario: Scheduled refresh

- **WHEN** the refresh cadence triggers
- **THEN** a new masked copy is generated and verified before replacing the old one

#### Scenario: Concurrent refresh attempt

- **WHEN** a refresh is already in progress
- **THEN** the new refresh request is queued or rejected (no concurrent masking)

### Requirement: Storage

The masked copy SHALL be stored in S3 with SSE-KMS encryption, versioning, public-access block, and bucket policy. Retention and deletion policies SHALL comply with GDPR/PIA requirements.

#### Scenario: Storage configured

- **WHEN** the masked copy is stored
- **THEN** it is encrypted at rest (SSE-KMS), versioned, and access-controlled

### Requirement: PII review

A PII review (OWASP/PIA) SHALL be completed and signed off before any masking pipeline is implemented or any masked data is used in CI.

#### Scenario: PII review passed

- **WHEN** the PII review is signed off
- **THEN** implementation may proceed

#### Scenario: PII review not passed

- **WHEN** the PII review is not completed or fails
- **THEN** no masking pipeline is implemented and no masked data is used
