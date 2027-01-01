# Spec Delta — ci-coverage-include

## Purpose

Stabilize the coverage report universe by configuring `coverage.include` in both Vitest configs, so that source files not imported by any test are counted as 0% coverage and can drag the floor down — restoring the tripwire's core invariant.

## ADDED Requirements

### Requirement: Coverage include SHALL be configured in both workspaces

Both `apps/server/vitest.config.ts` and `apps/client/vitest.config.js` SHALL define a `coverage.include` glob that pins the source universe.

#### Scenario: Include configured in server

- **WHEN** the server Vitest config is loaded
- **THEN** `coverage.include` SHALL be defined with a glob matching source files
- **Test:** Unit

#### Scenario: Include configured in client

- **WHEN** the client Vitest config is loaded
- **THEN** `coverage.include` SHALL be defined with a glob matching source files
- **Test:** Unit

#### Scenario: Unimported files appear at 0% in universe

- **WHEN** a full-suite coverage run executes with `coverage.include` configured
- **THEN** unimported source files SHALL appear in `coverage-summary.json` with 0% coverage
- **AND** they SHALL be able to drag the floor down
- **Test:** Integration

#### Scenario: Include absent excludes unimported files

- **WHEN** `coverage.include` is absent from a Vitest config
- **THEN** unimported source files SHALL NOT appear in `coverage-summary.json`
- **AND** the floor SHALL NOT reflect the true coverage gap
- **Test:** Integration

### Requirement: Coverage floor guard SHALL verify include presence

The `coverage-floor-guard` CI job SHALL assert that `coverage.include` is present in both Vitest configs via a config-importing assertion (not grep).

#### Scenario: Guard checks include presence

- **WHEN** the coverage floor guard runs
- **THEN** it SHALL import both configs and assert `config.test.coverage.include` is defined
- **AND** it SHALL fail if `coverage.include` is absent
- **Test:** Integration
