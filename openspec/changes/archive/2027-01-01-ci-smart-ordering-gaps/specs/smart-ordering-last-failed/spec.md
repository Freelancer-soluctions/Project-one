# Spec Delta — smart-ordering-last-failed

## Purpose

Expose Vitest 5.1's `--last-failed` as an npm script for the local dev loop, complementing fail-first ordering.

## ADDED Requirements

### Requirement: test:last-failed script SHALL exist in both workspaces

Both workspaces SHALL expose `test:last-failed` running `vitest run --last-failed --passWithNoTests`.

#### Scenario: Script works locally

- **WHEN** a developer runs `npm run test:last-failed`
- **THEN** only previously-failing tests SHALL run
- **AND** if no failures exist, the run SHALL exit 0 (--passWithNoTests)
- **Test:** Integration

### Requirement: Script SHALL be documented

The `--last-failed` script SHALL be documented in the local TIA workflow.

#### Scenario: Documented

- **WHEN** a developer reviews the local testing docs
- **THEN** they SHALL find `test:last-failed` and its use case
- **Test:** Unit
