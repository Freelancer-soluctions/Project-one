# Design

## Context

See proposal.md — Why. PR diff: `--mutate file:lines` from diff + `--incremental --force`.

## Goals / Non-Goals

**Goals:** Diff-scoped mutation run (3-8 min, advisory).

**Non-Goals:** Full sweep on PR; merge gate.

## Decisions

- **ADR-001:** `--mutate file:lines` from PR diff + `--incremental --force`.
- **ADR-002:** Advisory (never merge gate); promotes to blocking only after baseline stabilizes.

## Risks / Trade-offs

- [Noisy on first adoption] → advisory first.

## Migration Plan

1. Implement in PR workflow.
2. Validate duration (3-8 min).

## Open Questions

- (none)

## Agregador

- Pipeline separado; no merge gate. Veredicto: ver proposal.md.
