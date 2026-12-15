# Design

## Context

See proposal.md — Why. Stage 7 needs a Smoke Suite that runs critical user journeys as fail-fast before the
full E2E regression. This is distinct from Stage 6's Deployment Smoke Test.

## Goals / Non-Goals

**Goals:**

- Implement `testing-smoke-journeys` job in Stage 7 with `--grep @smoke`.
- Fail-fast: if smoke fails, regression does not run.
- Keep smoke suite bounded (< 5 min).

**Non-Goals:**

- No new test framework (uses Playwright @smoke tags).
- No synthetic monitoring (separate change).
- No UAT/acceptance (separate change).

## Decisions

### Decision 1: Same suite, filtered execution

- **Choice:** Use `--grep @smoke` on the same Playwright suite, not a separate test file.
- **Rationale:** Keeps smoke and regression in one place; tags control execution scope.
- **Alternative:** Separate smoke test files — rejected due to duplication.

### Decision 2: Fail-fast via job dependency

- **Choice:** `testing-smoke-journeys` runs first; `testing-e2e-regression` has `needs: testing-smoke-journeys`.
- **Rationale:** GitHub Actions `needs` ensures ordering. If smoke fails, regression is skipped.
- **Alternative:** Conditional `if:` — rejected because `needs` is cleaner and fail-closed.

## Risks / Trade-offs

- [Risk] Smoke tests may be flaky → Mitigation: use fixtures from `ci-stage7-test-data-isolation`.
- [Risk] Smoke suite may grow beyond 5 min → Mitigation: review @smoke tags regularly.

## Migration Plan

1. Tag critical journey tests with @smoke in `e2e/`.
2. Add `testing-smoke-journeys` job to Stage 7 workflow.
3. Set `needs: testing-smoke-journeys` on `testing-e2e-regression`.
4. Aggregators created by host `ci-stage7-e2e-regression` (tasks 3.1-3.2) — no local task needed.
