# cd-stage11-evidence-retention Specification

## Purpose

Defines evidence retention classes A/B/C with rotation, archival, and immutable storage. (Publish-after-smoke is owned by cd-stage10-immutable-release.)

## Requirements

### Requirement: Retention classes shall be defined

The system SHALL define classes A (CI artifacts 7-30d), B (release evidence 90d → archive), C (compliance/audit → immutable).

#### Scenario: Classes defined

- **WHEN** Stage 11 is activated
- **THEN** retention classes and periods are documented

### Requirement: Immutable storage shall be used for class C

Class C evidence SHALL be stored in S3 Object Lock (governance/compliance mode).

#### Scenario: Class C immutable

- **WHEN** class C evidence is stored
- **THEN** it is in S3 Object Lock and cannot be altered/deleted within retention

### Requirement: Retention enforcement shall run per class

The system SHALL rotate/archive/expire evidence per class A/B/C on schedule.

#### Scenario: Enforcement runs

- **WHEN** the retention job fires
- **THEN** evidence is rotated/archived/expired per class
