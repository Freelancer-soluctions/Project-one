# cd-stage10-db-expand Specification

## Purpose

cd-stage10-db-expand implements the corresponding item of the DEPLOY/TESTING box (Stage 10) defined in docs/ci-cd/ci-cd-pipeline-empresarial.md.

## Requirements

### Requirement: Expand-only

The cd-stage10-db-expand step SHALL eXPAND SHALL execute only additive migrations (ADD COLUMN, CREATE TABLE/INDEX, ADD CONSTRAINT nullable), reusing migration-expand-guard.mjs.

- EXPAND SHALL execute only additive migrations (ADD COLUMN, CREATE TABLE/INDEX, ADD CONSTRAINT nullable), reusing migration-expand-guard.mjs.

#### Scenario: Expand-only

- WHEN a migration contains DROP/RENAME THEN the guard fails (fail-closed).

### Requirement: Ordering

The cd-stage10-db-expand step SHALL eXPAND SHALL run after IaC apply and before app deploy (canary).

- EXPAND SHALL run after IaC apply and before app deploy (canary).

#### Scenario: Ordering

- WHEN ordering is violated THEN the job fails.

### Requirement: Failure

The cd-stage10-db-expand step SHALL if the migration fails to apply, the job SHALL fail closed.

- If the migration fails to apply, the job SHALL fail closed.

#### Scenario: Failure

- WHEN migration apply fails THEN the job fails (fail-closed).

### Requirement: N/A

The cd-stage10-db-expand step SHALL if no pending migrations, register N/A (exit 0).

- If no pending migrations, register N/A (exit 0).

#### Scenario: N/A

- WHEN no pending migrations THEN N/A is recorded.

### Requirement: CONTRACT excluded

The cd-stage10-db-expand step SHALL cONTRACT (DROP/RENAME) SHALL NOT run in this release (deferred).

- CONTRACT (DROP/RENAME) SHALL NOT run in this release (deferred).

#### Scenario: CONTRACT excluded

- WHEN a CONTRACT migration is attempted THEN it is rejected.
