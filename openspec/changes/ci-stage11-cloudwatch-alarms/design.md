# Design

## Context

See proposal.md — Why. AWS managed services (ALB/RDS) publish metrics; CloudWatch free tier = 10 alarms.

## Goals / Non-Goals

**Goals:** 10 free alarms (ALB×5 + RDS×5) with SNS notify at 5-min.

**Non-Goals:** Paid detailed monitoring; custom metrics beyond free tier.

## Decisions

- **ADR-001:** Use standard-resolution (5-min) alarms — free tier.
- **ADR-002:** SNS topic as single notification target; subscriber = on-call email/Slack channel (documented).
- **ADR-003:** Threshold table (metric, threshold, evaluation period, comparison) maintained in this design and referenced by IaC.

### Threshold table

| Metric                    | Threshold         | Period | Comparison           |
| ------------------------- | ----------------- | ------ | -------------------- |
| HealthyHostCount          | < 1               | 5 min  | LessThanThreshold    |
| UnHealthyHostCount        | > 0               | 5 min  | GreaterThanThreshold |
| TargetResponseTime        | > 1s              | 5 min  | GreaterThanThreshold |
| HTTPCode_Target_5XX_Count | > 10              | 5 min  | GreaterThanThreshold |
| RequestCount              | anomaly/0 (basic) | 5 min  | —                    |
| CPUUtilization            | > 80%             | 5 min  | GreaterThanThreshold |
| FreeStorageSpace          | < 20%             | 5 min  | LessThanThreshold    |
| DatabaseConnections       | > 80% max         | 5 min  | GreaterThanThreshold |
| ReadLatency               | > 20ms            | 5 min  | GreaterThanThreshold |
| WriteLatency              | > 20ms            | 5 min  | GreaterThanThreshold |

## Risks / Trade-offs

- [Metric availability] → verify service publishes required metrics.
- [Free tier exhaustion] → document chosen set; no additions without budget.

## Migration Plan

1. Provision alarms in staging, validate notifications.
2. Promote to production.

## Open Questions

- Exact ALB/RDS metric names per AWS region (verify with AWS docs).

## Agregador

- Member of: `stage11-monitoring` (sub) / `stage11-complete` (root) via `ci-stage11-aggregator-topology`.
- Veredicto: ver proposal.md.
