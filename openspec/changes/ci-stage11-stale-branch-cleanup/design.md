# Design

## Context

See proposal.md — Why. Auto-delete setting may be blocked by rulesets.

## Goals / Non-Goals

**Goals:** Auto-delete setting + stale branch cleanup job with dry-run.

**Non-Goals:** Deleting protected/default/release branches.

## Decisions

- **ADR-001:** Enable auto-delete setting first; job covers the rest.
- **ADR-002:** Dry-run before destructive deletion.

## Risks / Trade-offs

- [Rulesets block] → document status.
- [Accidental deletion] → dry-run + protected list.

## Migration Plan

1. Enable auto-delete setting.
2. Implement cleanup job with dry-run.
3. Promote.

## Open Questions

- (none)

## Agregador

- Excluded from `stage11-monitoring`/`stage11-complete` (per aggregator proposal: separate workflow / post-CD / governance).
- Best-effort hygiene; no merge gate. Veredicto: ver proposal.md.
