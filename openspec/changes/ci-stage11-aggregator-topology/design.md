# Design

## Context

See proposal.md — Why. Follows Stage 8/9/10 topology pattern. Stage 11 is POST-CD per §23.3.

## Goals / Non-Goals

**Goals:** Aggregator modes + conditional skip + deploy-production engagement + topology validation.

**Non-Goals:** New gates beyond aggregation; paid tooling.

## Decisions

- **ADR-001:** Reuse stage-aggregator-verdict.mjs (single script, modes).
- **ADR-002:** Conditional skip flags per Stage 8 pattern (BTF_AVAILABLE, FRONTEND_ENABLED).
- **ADR-003: Placement.** All _included_ members (observability, slo, cloudwatch, falco, rum, incident-response, auto-remediation) run pre-deploy and are engaged into `deploy-production.needs` without cycle (validated by `validateStage11Topology`). Genuinely POST-CD work (uptime, business-kpi, dora-export, status-page, backup-restore, postmortem) runs in separate workflows and is **excluded** from the aggregator — not in-aggregator ADVISORY members. ADVISORY semantics apply only to excluded jobs (they report, they do not gate).
- **ADR-004: Cycle control.** `validateStage11Topology` (Stage 10 analogue) proves no cycle; pending members use placeholders until they land.

## Risks / Trade-offs

- [Cycle] → validate with actionlint + validateStage11Topology.
- [Skip auth] → follow Stage 8 tests.
- [ADVISORY inside blocking] → document non-failing semantics.

## Migration Plan

1. Add modes + constants + topology map + validate function + tests.
2. Wire deploy.yml jobs.
3. Validate actionlint.

## Open Questions

- (none)

## ADVISORY-member non-failing semantics

ADVISORY members (jobs that report but do not gate) inside `stage11-monitoring`
are documented in the exclusion list in proposal.md. They run in separate
workflows and are NOT part of `STAGE11_TOPOLOGY`. Within the aggregator, any
member job that is `skipped` is only authorized if it matches a conditional
skip flag (`BTF_AVAILABLE`, `FRONTEND_ENABLED`) or is a `DISABLED_JOBS` entry.
All other skips, failures, or cancellations taint the aggregator (fail-closed).
`stage11-complete` aggregates `stage11-monitoring` and inherits its verdict.

## Agregador

- Member of: `stage11-monitoring` (sub) / `stage11-complete` (root) via `ci-stage11-aggregator-topology`.
- Veredicto: ver proposal.md.
