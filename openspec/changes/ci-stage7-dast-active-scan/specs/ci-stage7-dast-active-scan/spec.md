# Spec Delta

## Purpose

DAST Active Scan auth-aware (OWASP ZAP Automation Framework) contra staging con límites obligatorios, corte de
emergencia, y auth. Bloqueante desde día 1. Anfitrión del agregador `stage7-security-complete`.

## ADDED Requirements

### Requirement: DAST active scan job in Stage 7

The system SHALL have a `security-dast-active-scan` job in the Stage 7 (post-deploy) workflow that runs OWASP ZAP
Automation Framework active scan against the staging environment.

#### Scenario: Job exists

- **WHEN** the Stage 7 workflow runs
- **THEN** the `security-dast-active-scan` job executes

#### Scenario: Job is blocking

- **WHEN** the DAST scan fails (critical/high findings or limits exceeded)
- **THEN** the Stage 7 security stage fails (fail-closed)

### Requirement: Host whitelist guard (staging only)

The system SHALL verify that the scan target is the staging host. The scan SHALL NEVER run against production.

#### Scenario: Staging target passes

- **WHEN** the scan target is the staging host
- **THEN** the scan proceeds

#### Scenario: Production target blocked

- **WHEN** the scan target is NOT the staging host
- **THEN** the job fails (fail-closed) before launching the scan

### Requirement: Mandatory scan limits

The system SHALL configure mandatory limits in the activeScan job: maxScanDurationInMins, maxRuleDurationInMins,
threadPerHost, and delayInMs (rate limit between requests).

#### Scenario: Limits configured

- **WHEN** the active scan runs
- **THEN** maxScanDurationInMins, maxRuleDurationInMins, threadPerHost, and delayInMs are all set (not default unlimited)

#### Scenario: Default unlimited blocked

- **WHEN** any limit is left at default (unlimited)
- **THEN** the job fails (fail-closed)

### Requirement: Emergency cutoff (Monitor Job Test)

The system SHALL use Monitor Job Tests to cut the scan if staging degrades (stats.responseTime, stats.code 5xx).

#### Scenario: Degradation detected

- **WHEN** staging response time or 5xx rate exceeds thresholds during the scan
- **THEN** the Monitor Job Test fails and the scan is terminated

#### Scenario: In-memory statistics enabled

- **WHEN** the scan runs
- **THEN** in-memory statistics are enabled (required for Monitor Job Tests)

### Requirement: Auth via Automation Framework

The system SHALL authenticate the scan using the Automation Framework context (form, JSON, script, or browser-based).

#### Scenario: Auth configured

- **WHEN** the active scan runs
- **THEN** an authentication context is configured (not anonymous scan)

#### Scenario: Auth failure blocks scan

- **WHEN** authentication fails
- **THEN** the scan does not proceed (fail-closed)

### Requirement: Result as artifact

The system SHALL produce the DAST scan result as an artifact for Stage 9 (security gate) consumption.

#### Scenario: Artifact uploaded

- **WHEN** the DAST scan completes
- **THEN** the scan result (SARIF/JSON) is uploaded as a workflow artifact

### Requirement: Aggregator strict verdict

The system SHALL be the host of `stage7-security-complete` aggregator (strict, no skips) and shall add it to
`stage7-complete` needs.

#### Scenario: Host creates aggregator

- **WHEN** the change is implemented
- **THEN** `stage7-security-complete` is created with `needs: security-dast-active-scan, security-api-authz-ab, security-api-rate-limit-burst, security-cloud-posture-prowler`

#### Scenario: Aggregator fails if DAST fails

- **WHEN** the `security-dast-active-scan` job fails
- **THEN** the `stage7-security-complete` aggregator fails (fail-closed)

#### Scenario: Mode registered

- **WHEN** the change is implemented
- **THEN** mode `stage7-security` is registered in `scripts/ci/stage-aggregator-verdict.mjs` with tests
