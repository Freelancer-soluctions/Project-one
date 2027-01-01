# ci-stage7-release-readiness-report Specification

## Purpose

Job que calcula el veredicto de readiness (PASS/FAIL) basado en los resultados de TESTING, SECURITY y QUALITY
de Stage 7, produciendo job summary (markdown) + readiness.json como artifact. También produce evidence manifest
(SHA-256 de cada archivo), waiver/known-issues register, y consume el Acceptance record de TESTING.

## Requirements

### Requirement: Release readiness report job

The system SHALL have a `governance-release-readiness-report` job in Stage 7 that calculates the readiness
verdict (PASS/FAIL) based on TESTING, SECURITY, and QUALITY results.

#### Scenario: Job exists

- **WHEN** the Stage 7 workflow runs
- **THEN** the `governance-release-readiness-report` job executes

#### Scenario: Job runs even when gates fail (fail-closed)

- **WHEN** any gate (TESTING, SECURITY, or QUALITY) fails
- **THEN** the readiness report job runs (if: always()) and produces a FAIL verdict
- **AND** the job summary shows which gate failed and links to the failing run

#### Scenario: Job is blocking

- **WHEN** the readiness report shows FAIL
- **THEN** the job fails with exit code 1

### Requirement: Job summary output

The system SHALL produce a job summary (markdown) with sections for functional (E2E/smoke), security (DAST,
cloud posture), and quality (a11y, visual). Each result links to the run/artifact that supports it.

#### Scenario: Summary produced

- **WHEN** the readiness report job completes
- **THEN** a markdown job summary is produced with sections for functional, security, and quality

#### Scenario: Links to runs/artifacts

- **WHEN** the job summary is produced
- **THEN** each result includes a link to the run/artifact that supports it

### Requirement: readiness.json artifact

The system SHALL produce a `readiness.json` file in the evidence artifact containing the verdict, timestamp,
and results per category.

#### Scenario: readiness.json produced

- **WHEN** the readiness report job completes
- **THEN** a `readiness.json` file is uploaded as part of the evidence artifact

#### Scenario: Verdict in readiness.json

- **WHEN** the readiness.json is produced
- **THEN** it contains the overall verdict (PASS/FAIL) and per-category results

### Requirement: Evidence manifest

The system SHALL produce an evidence manifest containing commit SHA, image digest, deployment/run ID,
environment, date, and SHA-256 of each evidence file.

#### Scenario: Manifest produced

- **WHEN** the readiness report job completes
- **THEN** an evidence manifest is produced with commit SHA, image digest, run ID, environment, date, and SHA-256 of each evidence file

#### Scenario: SHA-256 calculated locally

- **WHEN** the manifest is produced
- **THEN** SHA-256 of each evidence file is calculated by the job (not relying on GitHub's digest)

### Requirement: Waiver register

The system SHALL produce a waiver/known-issues register containing each accepted exception (a11y fingerprints,
DAST findings, quarantined tests) with owner, deadline, and reason.

#### Scenario: Waiver register produced

- **WHEN** the readiness report job completes
- **THEN** a waiver register is produced with entries containing owner, deadline, and reason

#### Scenario: Waiver register included in evidence

- **WHEN** the waiver register is produced
- **THEN** it is included in the evidence artifact

### Requirement: Acceptance record integration

The system SHALL consume the signed UAT checklist from TESTING (ci-stage7-acceptance-record) and include
the acceptance record in the readiness report.

#### Scenario: Acceptance record consumed

- **WHEN** the readiness report job runs
- **THEN** it consumes the UAT sign-off from ci-stage7-acceptance-record (does not re-run UAT)

#### Scenario: SoD exception recorded

- **WHEN** the approver equals the author of the change
- **THEN** a separation-of-functions exception is recorded (owner, deadline, reason)
- **AND** the exception is only mandatory if a client/auditor requires AC-5 or equivalent

### Requirement: Aggregator integration

The system SHALL have the readiness report job depend on `stage7-complete` aggregator with `if: always()`
so it runs even when gates fail.

#### Scenario: Job runs after all gates

- **WHEN** the Stage 7 workflow runs
- **THEN** the readiness report job runs after `stage7-complete` (needs: stage7-complete, if: always())

#### Scenario: Job evaluates gate results

- **WHEN** the readiness report job runs
- **THEN** it evaluates the results of all gates (success/failure) and produces the appropriate verdict
