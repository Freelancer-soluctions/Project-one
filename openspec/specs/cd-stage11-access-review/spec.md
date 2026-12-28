# cd-stage11-access-review Specification

## Purpose

Defines periodic access review scope, frequency, and evidence.

## Requirements

### Requirement: Access review scope shall be defined

The system SHALL define access review scope: approvers, ruleset bypass, environment reviewers, OIDC roles, service accounts, emergency accounts.

#### Scenario: Scope defined

- **WHEN** Stage 11 is activated
- **THEN** access review scope is documented

### Requirement: Service account inventory shall be maintained

Service accounts and OIDC roles SHALL be inventoried with owner, purpose, and permissions.

#### Scenario: Inventory maintained

- **WHEN** the review runs
- **THEN** inventory with owner/purpose/permissions is available

### Requirement: Review evidence shall be dated

Review evidence SHALL be dated with changes applied.

#### Scenario: Evidence dated

- **WHEN** a review completes
- **THEN** dated evidence and applied changes are recorded

### Requirement: Reviews shall run at policy-defined frequency

Access reviews SHALL run at the policy-defined frequency (privileged ≤90 days, standard ≤365 days).

#### Scenario: Frequency met

- **WHEN** the review schedule fires
- **THEN** the review runs within the defined frequency
