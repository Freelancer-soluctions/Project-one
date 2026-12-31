# Spec Delta — ci-coverage-branch-primary

## Purpose

Prioritize branch coverage as the primary metric in the ratchet proposal, since branch coverage is the strongest of the four line-based metrics for test effectiveness (Inozemtseva & Hopkins, ISSTA 2014).

## ADDED Requirements

### Requirement: Ratchet proposal SHALL order moves with branches first

`coverage-ratchet-cron.mjs` (or the ratchet proposal output) SHALL order proposed threshold moves with `branches` flagged as the primary metric.

#### Scenario: Branches ordered first

- **WHEN** the ratchet proposal is generated
- **THEN** branch coverage moves SHALL be listed first
- **AND** they SHALL be flagged as the primary metric
- **Test:** Unit

### Requirement: Coverage policy SHALL set branch objective as binding

`.coverage-policy.json` SHALL set the branch objective as the binding objective (already 70 client, 75 server — verify and document).

#### Scenario: Branch objective documented

- **WHEN** the coverage policy is reviewed
- **THEN** the branch objective SHALL be documented as the primary quality indicator
- **Test:** Unit
