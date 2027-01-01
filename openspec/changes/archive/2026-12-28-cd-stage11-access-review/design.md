# Design

## Context

See proposal.md — Why. SOC 2 no universal cadence; ISO 27001:2022 privileged ≥6 months (secondary source).

## Goals / Non-Goals

**Goals:** Scope + inventory + dated evidence.

**Non-Goals:** Paid IAM governance tools.

## Decisions

- **ADR-001:** Frequency defined in policy (privileged quarterly suggested, standard annually).
- **ADR-002:** Include service accounts + OIDC roles with owner/purpose/permissions.

## Risks / Trade-offs

- [Frequency not prescribed] → policy-defined.

## Migration Plan

1. Create inventory.
2. Run first review.
3. Document evidence.

## Open Questions

- (none)

## Agregador

- BLOCKING verdict enforced via release-readiness checklist + manual gate (documented in tasks), not via aggregator membership.
- Excluded from `stage11-monitoring`/`stage11-complete` (per aggregator proposal: separate workflow / post-CD / governance).
- Governance; no merge gate. Veredicto: ver proposal.md.
