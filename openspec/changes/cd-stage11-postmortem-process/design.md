# Design

## Context

See proposal.md — Why. SRE book postmortem culture.

## Goals / Non-Goals

**Goals:** Triggers + template + review gate + no PII.

**Non-Goals:** Paid incident management platforms.

## Decisions

- **ADR-001:** 5 SRE triggers as defined (choose thresholds per service).
- **ADR-002:** No user-identifying data in postmortem documents.

## Risks / Trade-offs

- [No review] → no learning; enforce review gate.

## Migration Plan

1. Create template in docs.
2. Adopt in incident process.

## Open Questions

- (none)

## Agregador

- Governance reporting; no merge gate. Veredicto: ver proposal.md.
