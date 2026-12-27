# Design

## Context

See proposal.md — Why. EKS Auto Mode max 21 days; managed node groups need patched AMI.

## Goals / Non-Goals

**Goals:** Node/AMI age check + task retirement alert + standalone lifetime check.

**Non-Goals:** Paid monitoring (GuardDuty).

## Decisions

- **ADR-001:** EKS Auto Mode: max 21 days (reducible, auto-replaced).
- **ADR-002:** Managed node groups: you deploy patched AMI.
- **ADR-003:** Fargate: alert on task retirement events (AWS Health).

## Risks / Trade-offs

- [Platform-dependent] → conditional logic per runtime.

## Migration Plan

1. Implement check per runtime.
2. Verify in staging.

## Open Questions

- (none)

## Agregador

- BLOCKING verdict enforced via release-readiness checklist + manual gate (documented in tasks), not via aggregator membership.
- Excluded from `stage11-monitoring`/`stage11-complete` (per aggregator proposal: separate workflow / post-CD / governance).
- Security; no merge gate. Veredicto: ver proposal.md.
