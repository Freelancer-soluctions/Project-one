# Proposal

## Why

Stage 11 needs CloudWatch alarms for managed AWS services (ALB/RDS) as a basic 5-minute availability/security signal, within the 10 free alarms budget.

## What Changes

- Define 10 free alarms: ALB×5 (HealthyHost, UnHealthyHost, TargetResponseTime, 5XX, RequestCount) + RDS×5 (CPU, FreeStorage, Connections, ReadLatency, WriteLatency).
- Basic 5-min resolution; SNS notification target.
- Document which metrics count toward the 10 free alarms.

## Capabilities

### New Capabilities

- `ci-stage11-cloudwatch-alarms`: Free-tier CloudWatch alarms for ALB/RDS.

### Modified Capabilities

- (none)

## Impact

- Affected workflows: deploy.yml (alarm provisioning), Stage 11 monitoring.
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3.

## Non-goals

- Paid detailed monitoring or custom metrics beyond free tier.
- GuardDuty/Inspector (de pago).

## Riesgos

- Free tier limits (10 alarms) require careful selection; document chosen set.
- Metric availability depends on AWS service configuration.

## Dependencias

- `cd-stage11-observability-stack` (context).
- AWS infra provisioned (Stage 6/10).

## Veredicto blocking/advisory

- **BLOCKING** desde día 1: alarmas básicas de servicios gestionados son safety net de producción.
