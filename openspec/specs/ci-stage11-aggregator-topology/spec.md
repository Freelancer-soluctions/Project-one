# ci-stage11-aggregator-topology Specification

## Purpose

Adds Stage 11 aggregator topology (stage11-monitoring + stage11-complete) with conditional skip flags and deploy-production engagement.

## Requirements

### Requirement: Stage 11 aggregator modes shall exist

The system SHALL provide `stage11-monitoring` and `stage11-complete` modes in stage-aggregator-verdict.mjs.

#### Scenario: Modes registered

- **WHEN** the aggregator runs
- **THEN** both modes are available and tested

### Requirement: Conditional skip flags shall be supported

The aggregator SHALL support conditional skip for BTF (Falco), FRONTEND_ENABLED (RUM), and AWS availability (`AWS_ROLE_ARN`) for AWS-gated Stage 11 jobs.

#### Scenario: Skip authorized

- **WHEN** condition is false
- **THEN** skip is authorized

#### Scenario: Skip denied

- **WHEN** condition is true but job skipped
- **THEN** aggregator fails

### Requirement: stage11-complete shall engage deploy-production

`stage11-complete` SHALL be in `deploy-production.needs` without a cycle.

#### Scenario: No cycle

- **WHEN** deploy.yml is parsed
- **THEN** stage11-complete is in needs and no cycle exists
