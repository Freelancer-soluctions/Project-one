# cd-stage10-traffic-router Specification

## Purpose

cd-stage10-traffic-router implements the corresponding item of the DEPLOY/TESTING box (Stage 10) defined in docs/ci-cd/ci-cd-pipeline-empresarial.md.

## Requirements

### Requirement: ALB blocking

The cd-stage10-traffic-router step SHALL aLB SHALL be the blocking default path (AWS LB Controller >=1.1.5, IP mode, --aws-region, ELB read permissions).

- ALB SHALL be the blocking default path (AWS LB Controller >=1.1.5, IP mode, --aws-region, ELB read permissions).

#### Scenario: ALB blocking

- WHEN ALB controller is ready THEN real weights are enabled.

### Requirement: Missing permissions

The cd-stage10-traffic-router step SHALL if the ALB controller lacks ELB read permissions, the job SHALL fail closed.

- If the ALB controller lacks ELB read permissions, the job SHALL fail closed.

#### Scenario: Missing permissions

- WHEN ALB controller lacks ELB read permissions THEN the job fails (fail-closed).

### Requirement: Gateway API advisory

The cd-stage10-traffic-router step SHALL gateway API SHALL remain advisory until the ALB vs Gateway API decision is closed (spike + ADR).

- Gateway API SHALL remain advisory until the ALB vs Gateway API decision is closed (spike + ADR).

#### Scenario: Gateway API advisory

- WHEN Gateway API is selected before the decision THEN it is advisory.

### Requirement: No router

The cd-stage10-traffic-router step SHALL without a router, canary runs best-effort by replica and is documented.

- Without a router, canary runs best-effort by replica and is documented.

#### Scenario: No router

- WHEN no router is configured THEN best-effort mode is documented.
