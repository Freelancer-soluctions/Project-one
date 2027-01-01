# cd-stage11-slo-error-budget Specification

## Purpose

Defines SLO monitoring with multi-window/multi-burn-rate alerts and the error-budget policy that gates releases, excluding marked smoke/load/pentest traffic from the SLI.

## Requirements

### Requirement: SLO shall be defined

The system SHALL define SLI (latency + availability), SLO target (99.9%), window (28-30d) and owner.

#### Scenario: SLO defined

- **WHEN** Stage 11 is activated
- **THEN** SLI/SLO/window/owner are documented and referenced by alerting

### Requirement: Multi-window burn-rate alerts shall be implemented

The system SHALL implement burn-rate alerts at 14.4× (1h/5m, 2%), 6× (6h/30m, 5%) as pages and 1× (3d/6h, 10%) as ticket.

#### Scenario: Alerts fire

- **WHEN** burn rate exceeds threshold
- **THEN** the corresponding page/ticket is created

### Requirement: Error budget policy shall freeze changes

When the error budget is exhausted over the preceding 4-week window, the system SHALL freeze all changes except P0 and security fixes until back within SLO.

#### Scenario: Budget exhausted

- **WHEN** budget consumed exceeds 100%
- **THEN** Code Freeze Check (Stage 9) blocks non-P0/non-security changes

### Requirement: Marked traffic shall be excluded from SLI

Smoke, load and pentest traffic (marked via header/User-Agent) SHALL be excluded from SLI and error budget.

#### Scenario: Marked traffic excluded

- **WHEN** a request carries the smoke/load/pentest marker
- **THEN** it is not counted in SLI or error budget

### Requirement: Postmortem shall trigger on large budget consumption

If a single incident consumes more than 20% of the error budget over a 4-week window, a postmortem SHALL be required.

#### Scenario: Large consumption

- **WHEN** a single incident exceeds 20% of the budget
- **THEN** a postmortem is mandated before further changes
