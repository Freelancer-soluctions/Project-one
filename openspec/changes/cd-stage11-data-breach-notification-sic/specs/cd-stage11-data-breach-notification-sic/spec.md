# Spec Delta

## Purpose

Defines the data breach notification runbook for SIC/RNBD (Colombia) with 15-business-day deadline.

## ADDED Requirements

### Requirement: 15-business-day reporting shall be defined

The system SHALL define a 15-business-day reporting deadline from detection + notice to the responsible team/area.

#### Scenario: Deadline defined

- **WHEN** a breach is detected
- **THEN** the 15-business-day clock starts

### Requirement: Responsable and Encargado shall report independently

Responsable and Encargado SHALL each report independently (non-substitutive).

#### Scenario: Both report

- **WHEN** a breach affects a controller and processor
- **THEN** both report separately

### Requirement: Jurisdiction shall be annotated

The runbook SHALL annotate jurisdiction (Colombia default) and map to local DPA if different.

#### Scenario: Jurisdiction noted

- **WHEN** the runbook is used
- **THEN** jurisdiction and mapping are documented

### Requirement: Data-subject notification shall be case-by-case

Data-subject notification SHALL be evaluated case-by-case (no general legal deadline); reasoning SHALL be documented.

#### Scenario: Case-by-case

- **WHEN** a breach is assessed
- **THEN** data-subject notification decision and reasoning are documented
