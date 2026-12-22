# Spec Delta

## Purpose

Cleans up old, non-referenced container digests with protected-digest guard and dry-run.

## ADDED Requirements

### Requirement: Protected digests shall be excluded

The system SHALL exclude deployed (staging/prod), previous prod digest (rollback), and release-linked digests from deletion.

#### Scenario: Protected excluded

- **WHEN** cleanup runs
- **THEN** protected digests are not deleted

### Requirement: Only complete digests shall be deleted

The system SHALL delete only complete digests outside retention, together with their attestation bundle.

#### Scenario: Complete digest deleted

- **WHEN** a digest is outside retention and not protected
- **THEN** the digest + attestation are deleted

### Requirement: Dry-run shall precede destructive deletion

The system SHALL run in dry-run mode first; destructive deletion requires explicit activation.

#### Scenario: Dry-run first

- **WHEN** the job is first enabled
- **THEN** it runs in dry-run mode

### Requirement: Per-run deletion cap shall be enforced

The system SHALL delete at most N digests per run.

#### Scenario: Cap enforced

- **WHEN** cleanup runs
- **THEN** no more than N digests are deleted
