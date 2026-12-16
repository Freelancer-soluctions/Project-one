# Spec Delta

## Purpose

Cloud posture scan deployed (Prowler) contra cuenta AWS con rol read-only, ejecución nocturna + IaC trigger.
Advisory (no bloqueante) hasta baseline limpio. Fuera del agregador `stage7-security-complete` (corre en
workflow separado `scheduled-security.yml`); produce artifact que Stage 9 consume directamente.

## ADDED Requirements

### Requirement: Prowler cloud posture scan job

The system SHALL have a `security-cloud-posture-prowler` job that runs Prowler against the AWS account.

#### Scenario: Job exists

- **WHEN** the scheduled cron or IaC change triggers
- **THEN** the `security-cloud-posture-prowler` job executes `prowler aws`

#### Scenario: Advisory (not blocking)

- **WHEN** Prowler finds failed checks
- **THEN** the job reports findings but does NOT block (advisory, exit code 0 or continue-on-error)

### Requirement: Read-only credentials via OIDC

The system SHALL use a ProwlerScan role with SecurityAudit + job-function/ViewOnlyAccess + prowler-additions-policy.json,
assumed via OIDC with External ID.

#### Scenario: OIDC role assumption

- **WHEN** the Prowler job runs
- **THEN** it assumes the ProwlerScan role via OIDC with External ID

#### Scenario: Read-only permissions

- **WHEN** reviewing the role
- **THEN** it has only read permissions (SecurityAudit + ViewOnlyAccess + additions policy)

### Requirement: Scope limited to AWS account

The system SHALL scan AWS account posture only (not Kubernetes CIS, which is Stage 6 kube-bench).

#### Scenario: AWS scope

- **WHEN** Prowler runs
- **THEN** it scans AWS account posture (not K8s CIS)

#### Scenario: Services limited

- **WHEN** Prowler runs
- **THEN** it uses --services to limit scope and reduce runtime

### Requirement: Report as artifact

The system SHALL produce Prowler report (CSV/HTML) as artifact for Stage 9 consumption.

#### Scenario: Artifact uploaded

- **WHEN** Prowler completes
- **THEN** the report is uploaded as a workflow artifact

### Requirement: Exit code handling

The system SHALL handle Prowler exit code 3 (failed checks) as non-blocking (use -z or continue-on-error).

#### Scenario: Exit code 3 handled

- **WHEN** Prowler finds failed checks (exit code 3)
- **THEN** the job does not fail (advisory mode)

### Requirement: Outside aggregator (separate workflow)

The system SHALL NOT be a member of `stage7-security-complete` aggregator. Prowler runs on cron/IaC trigger in a
separate workflow (`scheduled-security.yml`). It produces an artifact that Stage 9 consumes directly.

#### Scenario: Outside aggregator

- **WHEN** reviewing the pipeline
- **THEN** Prowler is NOT in `stage7-security-complete` needs (runs on separate workflow)

#### Scenario: Artifact consumed by Stage 9

- **WHEN** Prowler completes
- **THEN** the report is uploaded as artifact and Stage 9 consumes it directly
