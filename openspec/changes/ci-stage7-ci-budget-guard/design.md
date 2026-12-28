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

- **Choice:** Use `PLANNED_MINUTES` (default 35, overridable via env) as the budget consumption metric for the
  E2E regression job, instead of measuring the real job duration. The guard runs BEFORE the E2E regression
  (preventive gate), so the real duration is not yet available; the planned value is the conservative proxy.
- **Rationale:** The E2E regression is the most expensive job in Stage 7. Monitoring its planned duration is
  sufficient for a preventive gate and avoids depending on the timing API.
- **Alternative:** Measure real duration via the timing API — rejected because the guard runs before the job.

### Decision 2: Preventive gate (not corrective)

- **Choice:** The budget guard runs BEFORE the E2E regression (`needs` dependency). It checks if budget is already
  exhausted BEFORE launching the expensive job.
- **Rationale:** Preventive gate saves CI minutes. Corrective (after the fact) wastes the already-consumed minutes.
- **Alternative:** Corrective (run after regression) — rejected because it wastes already-consumed minutes.

### Decision 3: Data source via GitHub Actions API

- **Choice:** Use `GET /repos/{owner}/{repo}/actions/billing/usage` for monthly accumulated usage (org billing,
  falling back to user billing). Job duration is NOT fetched from the timing API; `PLANNED_MINUTES` is used as
  the proxy (see Decision 1). `GITHUB_RUN_ID` is accepted for forward-compat but unused in the current
  implementation.
- **Rationale:** The billing API provides accurate accumulated usage. The timing API is not needed because the
  guard is preventive (runs before the job).
- **Alternative:** Parse workflow logs / timing API — rejected due to fragility / not applicable to a
  preventive gate.

### Decision 4: Repo visibility detection

- **Choice:** Detect repo visibility via `GET /repos/{owner}/{repo}` API call (override via `REPO_VISIBILITY`).
  When the API succeeds but does not report a recognizable visibility, the function throws (fail-closed) rather
  than silently defaulting to `private`, so an ambiguous response never masks a billing gap. When the API itself
  fails (HTTP error), it also throws (fail-closed), matching the docs/spec.
- **Rationale:** Public repos have free runners; private repos have $12/mes budget. Fail-closed on ambiguity is
  safer than a silent fallback.
- **Alternative:** Hardcode visibility — rejected because it may change. Fallback to `private` on missing field —
  rejected in favor of fail-closed to avoid masking billing gaps.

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
