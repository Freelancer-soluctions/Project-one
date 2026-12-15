# Design

## Context

See proposal.md — Why. GitHub Actions pricing is per-minute with rounding up. The budget guard verifies that
CI usage stays within limits (private repos) or passes automatically (public repos).

## Goals / Non-Goals

**Goals:**

- Implement `governance-ci-budget-check` job that verifies CI budget.
- Apply different thresholds based on repo visibility (public vs private).
- Block (fail-closed) when budget is exceeded.

**Non-Goals:**

- No cost optimization (only verification).
- No billing API integration (uses GitHub Actions usage reports).
- No historical cost tracking (only current run).

## Decisions

### Decision 1: Job duration as budget proxy

- **Choice:** Use the `testing-e2e-regression` job duration (rounded up) as the budget consumption metric.
- **Rationale:** The E2E regression is the most expensive job in Stage 7. Monitoring its duration is sufficient.
- **Alternative:** Monitor all Stage 7 jobs — rejected due to complexity; E2E regression dominates.

### Decision 2: Preventive gate (not corrective)

- **Choice:** The budget guard runs BEFORE the E2E regression (`needs` dependency). It checks if budget is already
  exhausted BEFORE launching the expensive job.
- **Rationale:** Preventive gate saves CI minutes. Corrective (after the fact) wastes the already-consumed minutes.
- **Alternative:** Corrective (run after regression) — rejected because it wastes already-consumed minutes.

### Decision 3: Data source via GitHub Actions API

- **Choice:** Use GitHub Actions REST API (`GET /repos/{owner}/{repo}/actions/runs/{run_id}/timing`) to get job
  durations, and `GET /repos/{owner}/{repo}/actions/billing/usage` for monthly accumulated usage.
- **Rationale:** The GitHub Actions billing API provides accurate usage data. No need for external tools.
- **Alternative:** Parse workflow logs — rejected due to fragility.

### Decision 4: Repo visibility detection

- **Choice:** Detect repo visibility via `github.repository_visibility` or API call.
- **Rationale:** Public repos have free runners; private repos have $12/mes budget.
- **Alternative:** Hardcode visibility — rejected because it may change.

### Decision 5: Fail-closed on exhaustion

- **Choice:** The job fails (exit 1) if budget is exceeded or exhausted.
- **Rationale:** User explicitly requires blocking from day 1.
- **Alternative:** Advisory (exit 0 with warning) — rejected per user requirement.

## Risks / Trade-offs

- [Risk] In public repos, the guard is a no-op → Mitigation: documented, activates if repo goes private.
- [Risk] GitHub Actions pricing may change → Mitigation: update thresholds in spec when pricing changes.

## Migration Plan

1. Add `governance-ci-budget-check` job to Stage 7 workflow.
2. Implement budget verification logic (duration rounding, threshold check).
3. Aggregators created by host `ci-stage7-e2e-regression` (tasks 3.1-3.2) — no local task needed.
4. No database changes required.
