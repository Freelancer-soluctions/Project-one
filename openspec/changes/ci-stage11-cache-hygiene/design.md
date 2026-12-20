# Design

## Context

See proposal.md — Why. Purge by event (PR closed), not cron.

## Goals / Non-Goals

**Goals:** Cache purge by event + native eviction reliance.

**Non-Goals:** Custom cache eviction.

## Decisions

- **ADR-001:** Purge by event (PR closed), not cron.
- **ADR-002:** Rely on native eviction (7 days / 10 GB) for the rest.

## Risks / Trade-offs

- [Accidental deletion] → dry-run first.

## Migration Plan

1. Implement purge by event.
2. Verify in staging.

## Open Questions

- (none)

## Agregador

- Excluded from `stage11-monitoring`/`stage11-complete` (per aggregator proposal: separate workflow / post-CD / governance).
- Best-effort hygiene; no merge gate. Veredicto: ver proposal.md.
