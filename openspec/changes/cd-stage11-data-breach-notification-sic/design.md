# Design

## Context

See proposal.md — Why. SIC Single Circular tit. V cap. 2; Ley 1581/2012.

## Goals / Non-Goals

**Goals:** Runbook for 15-business-day reporting + role split + jurisdiction annotation.

**Non-Goals:** Legal advice; non-Colombia implementation.

## Decisions

- **ADR-001:** Colombia default jurisdiction (SIC/RNBD).
- **ADR-002:** Responsable and Encargado report independently.

## Risks / Trade-offs

- [Jurisdiction assumption] → confirm with counsel.
- [Role confusion] → document role mapping.

## Migration Plan

1. Create runbook in docs.
2. Adopt in incident process.

## Open Questions

- Confirm jurisdiction and obligation to register RNBD.

## Agregador

- Compliance reporting; no merge gate. BLOCKING verdict enforced via release-readiness checklist + compliance sign-off (not via aggregator membership).
- Veredicto: ver proposal.md.
