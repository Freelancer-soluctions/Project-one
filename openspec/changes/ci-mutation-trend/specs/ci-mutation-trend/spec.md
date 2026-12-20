# Spec Delta

## Purpose

Defines mutation trend scoreboard, badge, and waiver counting.

## ADDED Requirements

### Requirement: Report shall be generated

The system SHALL generate HTML + JSON + badge report.

#### Scenario: Report generated

- **WHEN** a mutation run completes
- **THEN** HTML/JSON/badge are produced

### Requirement: Trend storage shall retain score history

The system SHALL store mutation score history (14-30d) for trend analysis.

#### Scenario: History stored

- **WHEN** a run completes
- **THEN** score is appended to trend history

### Requirement: Badge shall be published

The system SHALL publish a mutation score badge (via Stryker dashboard or local artifact).

#### Scenario: Badge published

- **WHEN** a run completes
- **THEN** badge is updated

### Requirement: Waivers shall be counted per release

The system SHALL count `Stryker disable` waivers per release (triggered on release event).

#### Scenario: Waivers counted

- **WHEN** a release is cut
- **THEN** waiver count is reported
