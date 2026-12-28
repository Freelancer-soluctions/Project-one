# Design

## Context

See proposal.md — Why. Free/Team: no API/Git events, no streaming; orgs Git events 7-day. Polling REST + immutable bucket.

## Goals / Non-Goals

**Goals:** Polling export + SHA-256 manifest + immutable storage + recovery test.

**Non-Goals:** Enterprise streaming (only if available); paid SIEM.

## Decisions

- **ADR-001:** Polling REST API for Free/Team for Actions runs/logs only (audit log not available on Free/Team); streaming if Enterprise. Document accepted gap for audit log on Free/Team.
- **ADR-002:** S3 Object Lock (governance/compliance mode) as immutable store.
- **ADR-003:** SHA-256 manifest per export for integrity verification.

## Risks / Trade-offs

- [Free/Team limits] → document retention gap (Git events 7-day).
- [Storage cost] → Object Lock + versioning.

## Migration Plan

1. Create S3 Object Lock bucket.
2. Implement polling export + manifest.
3. Add recovery test.

## Open Questions

- (none)

## Agregador

- BLOCKING verdict enforced via release-readiness checklist + manual gate (documented in tasks), not via aggregator membership.
- Excluded from `stage11-monitoring`/`stage11-complete` (per aggregator proposal: separate workflow / post-CD / governance).
- Compliance reporting; no merge gate. Veredicto: ver proposal.md.
