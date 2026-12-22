# Design

## Context

See proposal.md — Why. Platform is ECS Fargate; auto-remediation is native to the scheduler.

## Goals / Non-Goals

**Goals:** Container health check + ALB TG health check + crash-loop alert + assisted actions with audit.

**Non-Goals:** Custom auto-revert; Kubernetes self-healing.

## Decisions

- **ADR-001:** Rely on ECS scheduler replacement (no custom restart logic).
- **ADR-002:** Assisted actions via workflow_dispatch with audit (not auto-executed).

## Risks / Trade-offs

- [Missing healthCheck] → delayed detection (only ALB).
- [Crash-loop throttle] → may mask failures; alert on churn.

## Migration Plan

1. Add healthCheck to task def in staging; verify replacement.
2. Add assisted actions workflows.
3. Promote to production.

## Open Questions

- Threshold for crash-loop alert (churn rate): default 3 replacements in 5 min (documented).

## Agregador

- Member of: `stage11-monitoring` (sub) / `stage11-complete` (root) via `ci-stage11-aggregator-topology`.
- Veredicto: ver proposal.md.
