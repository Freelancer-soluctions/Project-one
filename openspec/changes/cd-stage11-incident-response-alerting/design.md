# Design

## Context

See proposal.md — Why. Free tiers: JSM Free (3 agents, 200 SMS/mo), PagerDuty Free (5 users, 100 SMS+phone/mo), Grafana IRM Free (3 users, push/email/Slack/Teams/Telegram worldwide; SMS/phone subset paises).

## Goals / Non-Goals

**Goals:** Free-tier on-call + runbooks + severity classification + SNS wiring.

**Non-Goals:** Paid voice paging, advanced routing beyond free tier.

## Decisions

- **ADR-001:** Default to JSM Free or PagerDuty Free for SMS in Colombia (Grafana IRM excludes Colombia SMS on Free).
- **ADR-002:** SNS as single notification target from CloudWatch.

## Risks / Trade-offs

- [SMS quota exhaustion] → monitor usage; escalate to paid if needed.
- [Tool choice] → document decision in design.

## Migration Plan

1. Provision tool in staging; validate notifications.
2. Promote to production.

## Open Questions

- Final tool choice (JSM vs PagerDuty) for SMS in Colombia — to be closed in task 1.1.

## Agregador

- Member of: `stage11-monitoring` (sub) / `stage11-complete` (root) via `ci-stage11-aggregator-topology`.
- Veredicto: ver proposal.md.
