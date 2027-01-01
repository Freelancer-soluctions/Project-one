# cd-stage11-postmortem-process Specification

## Purpose

Defines blameless postmortem process with SRE triggers, template, and review gate.

## Requirements

### Requirement: Postmortem triggers shall be defined

The system SHALL define the 5 SRE postmortem triggers (downtime/degradation above threshold, data loss, on-call intervention, resolution time above threshold, monitoring failure).

#### Scenario: Triggers defined

- **WHEN** an incident occurs
- **THEN** trigger applicability is evaluated

### Requirement: Postmortem template shall be provided

A postmortem template SHALL include impact, timeline, cause, 5-whys, and what delayed detection/recovery.

#### Scenario: Template available

- **WHEN** a postmortem is created
- **THEN** the template is used

### Requirement: Anyone shall be able to request a postmortem

Any interested party SHALL be able to request a postmortem.

#### Scenario: Request accepted

- **WHEN** a request is made
- **THEN** a postmortem is initiated

### Requirement: Action items shall have owner and date

Action items SHALL have owner, date, and measurable criteria.

#### Scenario: Action items tracked

- **WHEN** a postmortem is closed
- **THEN** all action items have owner, date, and measurable criteria

### Requirement: Review shall be required before closing

A postmortem SHALL require review before closing; no user-identifying data SHALL be included.

#### Scenario: Review gate

- **WHEN** a postmortem is submitted
- **THEN** review is required before closure
