# cd-stage10-cdn-invalidation Specification

## Purpose

cd-stage10-cdn-invalidation implements the corresponding item of the DEPLOY/TESTING box (Stage 10) defined in docs/ci-cd/ci-cd-pipeline-empresarial.md.

## Requirements

### Requirement: Non-versioned only

The cd-stage10-cdn-invalidation step SHALL only non-versioned paths (no hash in name) SHALL be invalidated.

- Only non-versioned paths (no hash in name) SHALL be invalidated.

#### Scenario: Non-versioned only

- WHEN a path contains a hash THEN it is not invalidated.

### Requirement: After 100%

The cd-stage10-cdn-invalidation step SHALL invalidation SHALL run after reaching 100% of the rollout.

- Invalidation SHALL run after reaching 100% of the rollout.

#### Scenario: After 100%

- WHEN invalidation runs before 100% THEN the job fails.

### Requirement: Quota

The cd-stage10-cdn-invalidation step SHALL paths SHALL be counted against the 1,000 free/month account-wide (a wildcard counts as 1).

- Paths SHALL be counted against the 1,000 free/month account-wide (a wildcard counts as 1).

#### Scenario: Quota

- WHEN quota is exceeded THEN a warning is emitted.

### Requirement: N/A

The cd-stage10-cdn-invalidation step SHALL if CloudFront is not used, register N/A (exit 0); advisory, does not block release.

- If CloudFront is not used, register N/A (exit 0); advisory, does not block release.

#### Scenario: N/A

- WHEN CloudFront is not in use THEN N/A is recorded.

### Requirement: Advisory failure

The cd-stage10-cdn-invalidation step SHALL invalidation failure SHALL be advisory (exit 0 + warning) and SHALL NOT block the release or skip the smoke gate.

- Invalidation failure SHALL be advisory (exit 0 + warning) and SHALL NOT block the release or skip the smoke gate.

#### Scenario: Advisory failure

- WHEN invalidation fails THEN a warning is recorded and the release continues.
