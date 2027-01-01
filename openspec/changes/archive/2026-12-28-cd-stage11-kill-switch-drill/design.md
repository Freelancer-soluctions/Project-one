# Design

## Context

See proposal.md — Why. Drill: flip → time → verify off → verify no side effects → log → flip back → time.

## Goals / Non-Goals

**Goals:** Scheduled drill with attestation artifact.

**Non-Goals:** Automated kill-switch; blocking deploy gate.

## Decisions

- **ADR-001:** Monthly in staging, quarterly in prod (low-risk feature, stop condition).
- **ADR-002:** Attestation stored as workflow artifact.

## Risks / Trade-offs

- [Prod disruption] → stop condition + low-risk feature only.

## Migration Plan

1. Add scheduled workflow in staging.
2. Promote to production game day.

## Open Questions

- (none)

## Agregador

- Scheduled workflow; no merge gate. Veredicto: ver proposal.md.
