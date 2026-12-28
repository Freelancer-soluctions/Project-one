# cd-stage10-deploy-aggregator-topology Specification

## Purpose

cd-stage10-deploy-aggregator-topology implements the corresponding item of the DEPLOY/TESTING box (Stage 10) defined in docs/ci-cd/ci-cd-pipeline-empresarial.md.

## Requirements

### Requirement: Modes definition

The cd-stage10-deploy-aggregator-topology step SHALL the aggregator SHALL define 8 modes: stage10-deploy-preconditions, stage10-deploy-iac, stage10-deploy-db, stage10-deploy-strategy, stage10-deploy-analysis, stage10-deploy-cdn, stage10-deploy-testing, stage10-deploy-governance.

- The aggregator SHALL define 8 modes: stage10-deploy-preconditions, stage10-deploy-iac, stage10-deploy-db, stage10-deploy-strategy, stage10-deploy-analysis, stage10-deploy-cdn, stage10-deploy-testing, stage10-deploy-governance.

#### Scenario: Modes definition

- WHEN a mode is missing THEN the topology check fails.

### Requirement: Job-mode mapping

Every stage10 job SHALL be mapped to exactly one mode: preconditions->preconditions, iac-apply->iac, db-expand->db, canary-strategy+traffic-router->strategy, canary-analysis-rollback+roll-forward-hotfix (policy-check)->analysis, cdn-invalidation->cdn, testing-production-smoke->testing, deployment-event-record+immutable-release+dora-capture->governance.

- Every stage10 job SHALL be mapped to exactly one mode: preconditions->preconditions, iac-apply->iac, db-expand->db, canary-strategy+traffic-router->strategy, canary-analysis-rollback+roll-forward-hotfix (policy-check)->analysis, cdn-invalidation->cdn, production-smoke->testing.

#### Scenario: Job-mode mapping

- WHEN an unmapped job exists THEN the topology check fails.

### Requirement: Strict verdict

The cd-stage10-deploy-aggregator-topology step SHALL each aggregator SHALL fail on failure, cancelled, or unauthorized skipped (no authorized skips for production gates; N/A via exit 0 is counted as success).

- Each aggregator SHALL fail on failure, cancelled, or unauthorized skipped (no authorized skips for production gates; N/A via exit 0 is counted as success).

#### Scenario: Strict verdict

- WHEN a member fails or is skipped without authorization THEN the aggregator fails (fail-closed).

### Requirement: Root engagement

The cd-stage10-deploy-aggregator-topology step SHALL deploy-production.needs SHALL engage the stage10-deploy-\* aggregators (not individual jobs) with a cycle check.

- deploy-production.needs SHALL engage the stage10-deploy-\* aggregators (not individual jobs) with a cycle check.

#### Scenario: Root engagement

- WHEN a cycle is detected THEN the topology check fails.

### Requirement: N/A semantics

The cd-stage10-deploy-aggregator-topology step SHALL n/A results (exit 0 with registered N/A) SHALL count as success and SHALL NOT be treated as a skip.

- N/A results (exit 0 with registered N/A) SHALL count as success and SHALL NOT be treated as a skip.

#### Scenario: N/A semantics

- WHEN a job exits 0 with N/A THEN the aggregator counts it as success.
