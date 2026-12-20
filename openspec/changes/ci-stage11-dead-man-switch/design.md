# Design

## Context

See proposal.md — Why. Free: Healthchecks.io 20, Better Stack 10, Cronitor 5. Healthchecks.io autoalojable.

## Goals / Non-Goals

**Goals:** Free heartbeat + ping on completion + alert on missing.

**Non-Goals:** Paid monitoring.

## Decisions

- **ADR-001:** Healthchecks.io recommended (20 checks, autoalojable).
- **ADR-002:** Ping on workflow completion (not start).

## Risks / Trade-offs

- [Free caps] → 20 checks may be insufficient; verify.
- [Cron weekly/monthly] → unverified on free tier.
- [Ping URL is a credential] → store HEALTHCHECKS_PING_URL as Actions secret; mask in logs.

## Migration Plan

1. Provision tool.
2. Add ping to each scheduled workflow.
3. Verify alert on missing ping.

## Open Questions

- Free-tier cron weekly/monthly support (verify in account).

## Agregador

- Excluded from `stage11-monitoring`/`stage11-complete` (per aggregator proposal: separate workflow / post-CD / governance).
- Scheduled; excluded from deploy aggregator. Veredicto: ver proposal.md.
