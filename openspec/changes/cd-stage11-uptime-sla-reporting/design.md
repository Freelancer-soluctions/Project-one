# Design

## Context

See proposal.md — Why. UptimeRobot free excludes heartbeat; use Healthchecks.io/Better Stack.

## Goals / Non-Goals

**Goals:** Uptime tracking + external watchdog with tolerance.

**Non-Goals:** Paid providers; contractual SLA reporting.

## Decisions

- **ADR-001:** Healthchecks.io or Better Stack for heartbeat (free tier supports cron).
- **ADR-002:** Tolerance > expected schedule delay (mitigate 8-14h anecdotal delays).

## Risks / Trade-offs

- [False positives] → tolerance exceeds expected delay.
- [ToS ambiguity] → verify before production reliance.

## Migration Plan

1. Configure provider in staging; validate alerts.
2. Promote to production.

## Open Questions

- Final provider choice (Healthchecks.io vs Better Stack).

## Agregador

- Member of: `stage11-monitoring` (sub) / `stage11-complete` (root) via `ci-stage11-aggregator-topology`.
- Veredicto: ver proposal.md.
