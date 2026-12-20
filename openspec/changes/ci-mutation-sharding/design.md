# Design

## Context

See proposal.md — Why. No official merge command; custom JSON merge needed.

## Goals / Non-Goals

**Goals:** Parallel sharding + custom report merge.

**Non-Goals:** Merge gate.

## Decisions

- **ADR-001:** Matrix via `--mutate file:start-end`.
- **ADR-002:** Custom JSON report merge (no official command).

## Risks / Trade-offs

- [No official merge] → custom merge; maintenance burden.

## Migration Plan

1. Implement only if pilot shows runtime > budget.
2. Add matrix + merge.

## Open Questions

- Whether to implement (depends on pilot).

## Agregador

- Pipeline separado; no merge gate. Veredicto: ver proposal.md.
