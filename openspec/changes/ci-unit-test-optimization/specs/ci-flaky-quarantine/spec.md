# Spec Delta: ci-flaky-quarantine (MODIFIED)

## MODIFIED Requirements

### Requirement: Quarantine list with human restoration

Tests SHALL be quarantined only by adding an entry to the committed quarantine list `.github/flaky-quarantine.yml` recording file path, date, reason and owner. Blocking PR runs SHALL exclude quarantined tests, the nightly full-suite run SHALL execute them anyway, and removal of an entry SHALL require a human pull request.

A workflow MAY generate a pull request (bot) with evidence and a proposed quarantine entry, but SHALL NOT create, modify or remove entries in `.github/flaky-quarantine.yml` directly — the entry is only applied when a human merges the bot PR. Auto-quarantine and auto-removal are prohibited; only auto-detection and auto-proposal are permitted.

#### Scenario: Quarantined failure does not block the PR

- **WHEN** a test listed in `.github/flaky-quarantine.yml` fails during a blocking PR run
- **THEN** the PR run does not fail because of that test and the run report shows that it was excluded by the quarantine list
- **AND** the entry remains in the list (only a human PR can remove it)

#### Scenario: Nightly run provides restoration evidence

- **WHEN** the nightly full-suite run executes a quarantined test (quarantine exclusions do not apply to it) and it passes or fails
- **THEN** its result feeds the weekly pass-rate metric so the owner can decide on restoration with data

#### Scenario: Restoration requires a human pull request

- **WHEN** the weekly report shows a quarantined test with a pass rate at or above 95% across the last 14 days
- **THEN** no automation removes the entry; only a human pull request deleting it returns the test to blocking runs

#### Scenario: Bot-generated quarantine proposal

- **WHEN** the flaky auto-detection identifies a test with pass-rate <95% in >=10 runs over 14 days
- **THEN** the system SHALL generate a pull request (bot) with the evidence and proposed quarantine entry
- **AND** the PR SHALL NOT auto-merge; human review and merge is required
- **AND** `.github/flaky-quarantine.yml` SHALL NOT be modified until the bot PR is merged

#### Scenario: Protected path guard

- **WHEN** a test flaky is in a protected path (auth, pagos, migraciones DB, contract tests, security gates)
- **THEN** the system SHALL NOT generate a quarantine proposal for that test
- **AND** the test SHALL remain blocking (fix or keep red)

- **Test:** Integration
