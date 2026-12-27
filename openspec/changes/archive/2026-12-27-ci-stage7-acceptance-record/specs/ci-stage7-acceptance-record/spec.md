# Spec Delta

## Purpose

UAT automatizado (tests con ID de requisito del PRD, RTM) + checklist manual firmado → Acceptance record consumido
por Stage 9. Fail-closed: sin sign-off, no hay deploy a producción.

## ADDED Requirements

### Requirement: UAT automated with requirement IDs

The system SHALL have automated UAT tests tagged with requirement IDs from the PRD (RTM — Requirements Traceability Matrix).

#### Scenario: Tests tagged with requirement IDs

- **WHEN** an automated UAT test runs
- **THEN** it is tagged with a requirement ID from the PRD (e.g., @RN-001)

#### Scenario: RTM coverage

- **WHEN** the UAT suite runs
- **THEN** all PRD requirements with automated tests are covered

### Requirement: Manual UAT checklist signed

The system SHALL have a manual UAT checklist that is signed off by stakeholders. The signed checklist feeds the
Acceptance record.

#### Scenario: Checklist exists

- **WHEN** UAT manual testing is performed
- **THEN** a checklist is completed and signed by the stakeholder

#### Scenario: Sign-off recorded

- **WHEN** the checklist is signed
- **THEN** the sign-off is recorded in the Acceptance record with timestamp and approver

### Requirement: Acceptance record consumed by Stage 9

The system SHALL produce an Acceptance record that Stage 9 (Approval) consumes without repeating UAT.

#### Scenario: Stage 9 consumes record

- **WHEN** Stage 9 runs
- **THEN** it reads the Acceptance record from Stage 7, not re-running UAT

#### Scenario: No UAT repetition

- **WHEN** reviewing the pipeline
- **THEN** UAT is performed once in Stage 7 and consumed in Stage 9

### Requirement: Fail-closed acceptance gate

The system SHALL fail (fail-closed) if the Acceptance record is not complete (missing sign-off or failed automated tests).

#### Scenario: Missing sign-off blocks deploy

- **WHEN** the Acceptance record has no manual sign-off
- **THEN** the `governance-acceptance-record` job fails (fail-closed)

#### Scenario: Failed automated tests block deploy

- **WHEN** automated UAT tests fail
- **THEN** the `governance-acceptance-record` job fails (fail-closed)

### Requirement: Aggregator strict verdict

The system SHALL have `governance-acceptance-record` as a job in `stage7-acceptance-complete` aggregator (strict, no skips).

#### Scenario: Aggregator fails if acceptance fails

- **WHEN** the `governance-acceptance-record` job fails
- **THEN** the `stage7-acceptance-complete` aggregator fails (fail-closed)
