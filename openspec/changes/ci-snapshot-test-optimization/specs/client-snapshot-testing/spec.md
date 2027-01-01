# Spec Delta: client-snapshot-testing

## MODIFIED Requirements

### Requirement: Snapshot configuration is declared in the client Vitest config

`apps/client/vitest.config.js` SHALL declare `test.snapshotFormat` with a bounded output size (`maxOutputLength: 25000`) and `test.update` resolved explicitly from the environment: `'none'` when `process.env.CI` is truthy, `'new'` otherwise. No other Vitest config file SHALL enable snapshot writes.

#### Scenario: Local run creates missing snapshots only

- **WHEN** a developer runs the test suite locally (no `CI` env var) and a snapshot test has no stored reference
- **THEN** the run creates the missing snapshot and passes, and it does not modify or delete existing snapshots

#### Scenario: CI run never writes snapshots

- **WHEN** the test suite runs with `process.env.CI` truthy
- **THEN** `test.update` resolves to `'none'`, no snapshot file is written or deleted, and the run fails on a missing, mismatched, or obsolete snapshot

#### Scenario: The output budget does not truncate reviewed snapshots

- **WHEN** before phase F2 a throwaway component that serializes to more than 25000 characters is rendered through a snapshot test
- **THEN** the produced snapshot contains no truncation or collapse marker; if it does, the budget SHALL be raised and re-verified before any real snapshot lands
