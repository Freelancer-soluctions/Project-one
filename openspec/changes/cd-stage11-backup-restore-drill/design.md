# Design

## Context

See proposal.md — Why. Gap: no free managed backup-testing service verified.

## Goals / Non-Goals

**Goals:** RPO/RTO declaration + restore drill with RTO measurement.

**Non-Goals:** Paid backup services; blocking Stage 11.

## Decisions

- **ADR-001:** AWS-native snapshots (EBS/RDS) + restore to ephemeral env.
- **ADR-002:** Annotated as gap (storage cost + compute cost for ephemeral DB instance during drill; teardown required).
- **ADR-003:** Drill cadence: monthly (aligned with kill-switch drill).

## Risks / Trade-offs

- [Storage cost] → document.
- [No free managed service] → gap annotation.

## Migration Plan

1. Declare RPO/RTO.
2. Implement restore drill in staging.
3. Promote.

## Open Questions

- (none)

## Agregador

- Reporting/evidence; no merge gate. Veredicto: ver proposal.md.
