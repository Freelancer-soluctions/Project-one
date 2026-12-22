# Proposal

## Why

ECS auto-remediation is native to the platform (scheduler replaces unhealthy tasks). Stage 11 must ensure container health checks are declared and crash loops are alerted, plus assisted actions (rollback/flag-off/scale) via workflow_dispatch with audit. "Auto-restart" is not a Stage 11 automation, it is Stage 6 configuration.

## What Changes

- Declare container healthCheck in task definition + ALB target group health check.
- Verify ECS scheduler replacement + crash-loop throttle + desiredCount≥2 + maximumPercent.
- Add crash-loop/churn alert and assisted actions (rollback, flag-off, force scale) via workflow_dispatch with audit.
- Conditional skip if no AWS infra.

## Capabilities

### New Capabilities

- `cd-stage11-auto-remediation-ecs`: ECS auto-remediation + assisted actions (Stage 11).

### Modified Capabilities

- (none)

## Impact

- Affected infra: task definitions (healthCheck), ALB target groups.
- Affected workflows: deploy.yml (assisted actions).
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Custom auto-revert (rollback = Stage 10 to previous digest).
- Kubernetes self-healing (platform is ECS Fargate).

## Riesgos

- Missing container healthCheck → only ALB detects failure (delayed).
- Crash-loop throttle may mask repeated failures.

## Dependencias

- `cd-stage10-iac-apply`
- `cd-stage10-canary-strategy`
- `cd-stage10-roll-forward-hotfix`
- `cd-stage11-incident-response-alerting` (crash-loop alert target)

## Veredicto blocking/advisory

- **BLOCKING** (cond. skip no-AWS): auto-remediation is production safety net.
