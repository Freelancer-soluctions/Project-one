# sca-lockfile-compliance Specification (Delta)

## MODIFIED Requirements

### Requirement: Lockfile Audit Job Scope

The `lockfile-audit` job SHALL run only when the PR diff includes changes to `package.json` or `package-lock.json` (manifest or lockfile). When the diff does not include manifest/lockfile changes, the job SHALL be skipped, and the skip SHALL be authorized by the `prebuild-security-complete` aggregator.

#### Scenario: PR with manifest changes

- **WHEN** a PR modifies `package.json` or `package-lock.json`
- **THEN** `lockfile-audit` runs
- **AND** the aggregator verifies its result (pass/fail)

#### Scenario: PR without manifest changes

- **WHEN** a PR does not modify `package.json` or `package-lock.json`
- **THEN** `lockfile-audit` is skipped
- **AND** the aggregator tolerates the skip (authorized by path-scoping)
