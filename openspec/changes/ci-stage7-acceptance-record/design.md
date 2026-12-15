# Design

## Context

See proposal.md — Why. Stage 7 needs an Acceptance record (UAT automated + manual sign-off) that Stage 9
consumes without repeating UAT.

## Goals / Non-Goals

**Goals:**

- Implement `governance-acceptance-record` job in Stage 7.
- Automate UAT with requirement IDs (RTM).
- Produce signed checklist as Acceptance record.
- Fail-closed: no sign-off → no deploy to production.

**Non-Goals:**

- No implementation of Stage 9 approval gate (already exists, only consumes record).
- No synthetic monitoring (separate change).
- No UAT repetition in Stage 9.

## Decisions

### Decision 1: Acceptance record as GitHub Actions artifact

- **Choice:** Produce the Acceptance record as a workflow artifact (JSON + signed checklist).
- **Rationale:** GitHub Actions artifacts are immutable and traceable. Stage 9 downloads and verifies.
- **Alternative:** Store in external system (Jira/ServiceNow) — rejected due to complexity and cost.

### Decision 2: UAT tests tagged with requirement IDs

- **Choice:** Use Playwright test tags `@RN-xxx` matching PRD requirement IDs.
- **Rationale:** RTM (Requirements Traceability Matrix) requires mapping requirement→test. Tags enable filtering.
- **Alternative:** Separate test files per requirement — rejected due to duplication.

### Decision 3: Manual sign-off via GitHub Environment approval

- **Choice:** Use GitHub Environments with required reviewers for the manual sign-off step.
- **Rationale:** GitHub Environments provide audit trail (who approved, when) natively.
- **Alternative:** External approval (Jira/ServiceNow) — rejected due to cost and complexity.

## Risks / Trade-offs

- [Risk] Manual UAT may be slow → Mitigation: automate most, reserve manual for usability/business.
- [Risk] Checklist signed without real review (ritual) → Mitigation: evidence automation complements.
- [Risk] Stage 9 depends on Stage 7 artifact → Mitigation: artifact retention 90 days.

## Migration Plan

1. Tag UAT tests with requirement IDs in `e2e/`.
2. Add `governance-acceptance-record` job to Stage 7 workflow.
3. Produce Acceptance record artifact (JSON + signed checklist).
4. Aggregators created by host `ci-stage7-e2e-regression` (tasks 3.2-3.3) — no local task needed.
5. Configure Stage 9 to download and verify the Acceptance record.
