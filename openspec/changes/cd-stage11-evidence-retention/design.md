# Design

## Context

See proposal.md — Why. GitHub immutable releases inalterable but deletable (tag burned). S3 Object Lock no separate charge.

## Goals / Non-Goals

**Goals:** Retention classes A/B/C + immutable store + publish-after-smoke.

**Non-Goals:** Paid archival services.

## Decisions

- **ADR-001:** Three classes (A/B/C) with distinct retention periods.
- **ADR-002:** S3 Object Lock for class C (mode TBD: governance vs compliance).
- **ADR-003:** GitHub release published after prod smoke (tag burned if deleted).

## Risks / Trade-offs

- [Storage cost] → versioning auto-enabled; cost = storage + requests + retained versions.
- [Mode decision] → governance vs compliance pending.

## Migration Plan

1. Create S3 Object Lock bucket.
2. Implement retention jobs per class.
3. Update release workflow to publish after smoke.

## Open Questions

- Object Lock mode (governance vs compliance) and exact retention durations (per auditor/client).

## Agregador

- BLOCKING verdict enforced via release-readiness checklist + manual gate (documented in tasks), not via aggregator membership.
- Excluded from `stage11-monitoring`/`stage11-complete` (per aggregator proposal: separate workflow / post-CD / governance).
- Compliance reporting; no merge gate. Veredicto: ver proposal.md.
