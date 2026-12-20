# Design

## Context

See proposal.md — Why. Frontend-only, conditional on FRONTEND_ENABLED.

## Goals / Non-Goals

**Goals:** web-vitals → Grafana Faro (or own endpoint) with privacy defaults.

**Non-Goals:** Paid RUM beyond free tier; backend RUM.

## Decisions

- **ADR-001:** Grafana Faro (web-vitals lib) as default; own endpoint as fallback.
- **ADR-002:** Conditional skip via FRONTEND_ENABLED (Stage 8 pattern).

## Risks / Trade-offs

- [Quota unverified] → document and monitor.
- [Consent] → gate user meta behind explicit consent.

## Migration Plan

1. Integrate in client; verify in staging.
2. Promote to production.

## Open Questions

- Grafana Cloud RUM free-tier quotas (verify).

## Agregador

- Member of: `stage11-monitoring` (sub) / `stage11-complete` (root) via `ci-stage11-aggregator-topology`.
- Veredicto: ver proposal.md.
