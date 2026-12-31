# Spec Delta — ci-coverage-vitest5-semantics

## Purpose

Verify that the perFile/threshold semantics assumed by `check-coverage.mjs` still hold under the installed Vitest 5.1.2, and update stale version references in config comments.

## ADDED Requirements

### Requirement: Vitest version references SHALL be accurate

Config comments in both `apps/server/vitest.config.ts` and `apps/client/vitest.config.js` SHALL reference the installed Vitest version (5.1.2), not 4.1.11.

#### Scenario: Version comments updated

- **WHEN** a developer reads the Vitest config comments
- **THEN** they SHALL see the correct installed version (5.1.2)
- **AND** no reference to 4.1.11 SHALL remain
- **Test:** Unit

### Requirement: PerFile threshold semantics SHALL be verified under Vitest 5

A controlled test SHALL verify that Vitest 5.1.2's perFile threshold behavior matches what `check-coverage.mjs` assumes, and the result SHALL be documented.

#### Scenario: Semantics verified

- **WHEN** a controlled test with intentional per-file violations inside a glob is run under Vitest 5.1.2
- **THEN** the result (whether Vitest evaluates perFile inside globs or ignores it) SHALL be documented
- **AND** `check-coverage.mjs` SHALL be confirmed as the sole per-file enforcer (or adjusted if semantics changed)
- **Test:** Integration
