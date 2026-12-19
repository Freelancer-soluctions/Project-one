# Spec - cd-stage10-canary-analysis-rollback

## Purpose

cd-stage10-canary-analysis-rollback implements the corresponding item of the DEPLOY/TESTING box (Stage 10) defined in docs/ci-cd/ci-cd-pipeline-empresarial.md.

## ADDED Requirements

### Requirement: Empty data fail

The cd-stage10-canary-analysis-rollback step SHALL every successCondition SHALL require len(result) > 0 (empty data MUST NOT approve).

- Every successCondition SHALL require len(result) > 0 (empty data MUST NOT approve).

#### Scenario: Empty data fail

- WHEN len(result)==0 THEN the step fails.

### Requirement: Thresholds from baseline

The cd-stage10-canary-analysis-rollback step SHALL error/latency thresholds SHALL come from the versioned Stage 8 baseline.

- Error/latency thresholds SHALL come from the versioned Stage 8 baseline.

#### Scenario: Thresholds from baseline

- WHEN baseline is missing THEN the job fails.

### Requirement: Min requests (advisory)

The cd-stage10-canary-analysis-rollback step SHALL minimum requests before scoring is advisory until the value is defined; once defined, blocking.

- Minimum requests before scoring is advisory until the value is defined; once defined, blocking.

#### Scenario: Min requests (advisory)

- WHEN min requests is undefined THEN scoring proceeds in advisory mode.

### Requirement: Inconclusive pause

The cd-stage10-canary-analysis-rollback step SHALL inconclusive results SHALL pause the rollout at its step until human decision (resume/abort); no auto-approve.

- Inconclusive results SHALL pause the rollout at its step until human decision (resume/abort); no auto-approve.

#### Scenario: Inconclusive pause

- WHEN result is inconclusive THEN rollout pauses.

### Requirement: Failure rollback

The cd-stage10-canary-analysis-rollback step SHALL on failure, abort and return canary weight to 0 (Auto-rollback [FF]).

- On failure, abort and return canary weight to 0 (Auto-rollback [FF]).

#### Scenario: Failure rollback

- WHEN analysis fails THEN canary weight returns to 0.

### Requirement: Low traffic

The cd-stage10-canary-analysis-rollback step SHALL low traffic SHALL extend step duration or accept health-only canary (error/latency coarse); no subtle regression detection promised.

- Low traffic SHALL extend step duration or accept health-only canary (error/latency coarse); no subtle regression detection promised.

#### Scenario: Low traffic

- WHEN traffic is low THEN duration extends or health-only canary.

### Requirement: Traffic shifting

The cd-stage10-canary-analysis-rollback step SHALL traffic SHALL shift 5->25->50->100%, each step with its own analysis.

- Traffic SHALL shift 5->25->50->100%, each step with its own analysis.

#### Scenario: Traffic shifting

- WHEN a step fails THEN shifting stops and rollback triggers.
