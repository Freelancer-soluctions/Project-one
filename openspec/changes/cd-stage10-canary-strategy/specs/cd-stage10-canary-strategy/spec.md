# Spec - cd-stage10-canary-strategy

## Purpose

cd-stage10-canary-strategy implements the corresponding item of the DEPLOY/TESTING box (Stage 10) defined in docs/ci-cd/ci-cd-pipeline-empresarial.md.

## ADDED Requirements

### Requirement: Canary default

The cd-stage10-canary-strategy step SHALL canary SHALL be the default strategy for all services via Argo Rollouts Rollout CRD.

- Canary SHALL be the default strategy for all services via Argo Rollouts Rollout CRD.

#### Scenario: Canary default

- WHEN a service has no registered override THEN canary is used.

### Requirement: Alternatives opt-in

The cd-stage10-canary-strategy step SHALL blue-green and rolling SHALL only be enabled per service with documented registration (ADR per service).

- Blue-green and rolling SHALL only be enabled per service with documented registration (ADR per service).

#### Scenario: Alternatives opt-in

- WHEN a service is registered for blue-green THEN blue-green is used.

### Requirement: Router prerequisite

The cd-stage10-canary-strategy step SHALL the strategy job SHALL verify the Rollout CRD and traffic router readiness before starting.

- The strategy job SHALL verify the Rollout CRD and traffic router readiness before starting.

#### Scenario: Router prerequisite

- WHEN router is absent THEN canary runs best-effort by replica (documented).
