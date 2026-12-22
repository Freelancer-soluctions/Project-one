# Design

## Context

See proposal.md — Why. Options: Uptime Kuma (MIT, ~90k★, 90+ notifiers), OpenStatus (AGPL), Upptime (GitHub Pages+Actions, hosting 0), Kener (MIT), Gatus (Apache).

## Goals / Non-Goals

**Goals:** Free self-hosted status page with incident comms.

**Non-Goals:** Paid status page services.

## Decisions

- **ADR-001:** Uptime Kuma recommended (MIT, mature, 90+ notifiers); Upptime if zero hosting preferred. Decision to be closed in task 1.1.
- **ADR-002:** Hosting target (self-host infra vs zero-hosting Upptime) decided in task 1.1.

## Risks / Trade-offs

- [Tool choice pending] → document decision.
- [Hosting cost] → prefer zero-hosting (Upptime) if budget zero.

## Migration Plan

1. Deploy in staging; verify.
2. Promote to production.

## Open Questions

- Final tool choice (Uptime Kuma vs Upptime vs others).

## Agregador

- External comms; no merge gate. Veredicto: ver proposal.md.
