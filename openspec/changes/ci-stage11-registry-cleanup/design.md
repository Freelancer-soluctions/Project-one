# Design

## Context

See proposal.md — Why. NO borrar "untagged" a ciegas.

## Goals / Non-Goals

**Goals:** Protected-digest guard + dry-run + tope por corrida + test on throwaway package.

**Non-Goals:** Deleting "untagged" blindly.

## Decisions

- **ADR-001:** Protected list: deployed (staging/prod), prev prod digest, release-linked.
- **ADR-002:** Dry-run first; tope por corrida; test on throwaway package.

## Risks / Trade-offs

- [Accidental deletion] → protected guard + dry-run + tope.
- [Registry API rate limits] → batch with delays.

## Migration Plan

1. Implement with dry-run.
2. Test on throwaway package.
3. Activate destructive mode.

## Open Questions

- (none)

## Agregador

- Excluded from `stage11-monitoring`/`stage11-complete` (per aggregator proposal: separate workflow / post-CD / governance).
- Scheduled; excluded from deploy aggregator. Veredicto: ver proposal.md.
