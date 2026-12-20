# Design

## Context

See proposal.md — Why. ECS injects secrets at container start; rotation requires new task.

## Goals / Non-Goals

**Goals:** Secret inventory + rotation verification + no long-lived CI creds.

**Non-Goals:** Vault/ESO (K8s-specific).

## Decisions

- **ADR-001:** ECS Secrets Manager/SSM via task definition (not Vault/ESO).
- **ADR-002:** Audit verifies task start time > last rotation time.
- **ADR-003:** Rotation-date source: Secrets Manager rotation metadata (if auto-rotation enabled) else SSM parameter LastModified; manual entry in inventory as fallback.

## Risks / Trade-offs

- [Rotation without redeploy] → stale tasks use old secret.
- [Forced redeploy disruption] → alert + approval before force in production; force automatically only in staging.

## Migration Plan

1. Create secret inventory.
2. Implement audit job.
3. Verify in staging.

## Open Questions

- (none)

## Agregador

- BLOCKING verdict enforced via release-readiness checklist + manual gate (documented in tasks), not via aggregator membership.
- Excluded from `stage11-monitoring`/`stage11-complete` (per aggregator proposal: separate workflow / post-CD / governance).
- Security; no merge gate. Veredicto: ver proposal.md.
