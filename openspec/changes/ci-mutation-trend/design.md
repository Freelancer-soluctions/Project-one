# Design

## Context

See proposal.md — Why. Artifact retention 14-30d; storage 500 MB Free.

## Goals / Non-Goals

**Goals:** Report + trend + badge + waiver count.

**Non-Goals:** Merge gate; paid dashboard.

## Decisions

- **ADR-001:** Badge via Stryker dashboard (free, github.com) or local artifact.
- **ADR-002:** Waiver count via script parsing disable comments.

## Risks / Trade-offs

- [Badge hosting] → third-party availability for private repos.

## Migration Plan

1. Add report step to mutation workflow.
2. Implement waiver counting script.

## Open Questions

- Badge hosting decision (dashboard vs local).

## Agregador

- Pipeline separado; no merge gate. Veredicto: ver proposal.md.
