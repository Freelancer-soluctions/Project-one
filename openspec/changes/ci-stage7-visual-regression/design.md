# Design

## Context

See proposal.md — Why. Stage 7 needs visual regression post-deploy (solo frontend) as complement of Stage 4
(PR-level). Conditional and advisory until calibrated.

## Goals / Non-Goals

**Goals:**

- Implement `quality-visual-regression` job in Stage 7 with Playwright toHaveScreenshot.
- Dedicated staging baseline (separate from Stage 4).
- Precondition: deterministic data (seed + clock + mask).
- Advisory in phase 1, promovible a bloqueante tras calibrar maxDiffPixels.

**Non-Goals:**

- No Accessibility Audit (separate change `ci-stage7-a11y-audit`).
- No Lighthouse CI (moved to Stage 8).
- No content/brand review gate (item del checklist UAT).
- No Chromatic/Percy (terceros innecesarios en plan Free).

## Decisions

### Decision 1: Playwright toHaveScreenshot (not Chromatic/Percy)

- **Choice:** Use Playwright toHaveScreenshot for visual comparison, self-hosted.
- **Rationale:** Chromatic/Percy upload captures to third parties (ToS issues with staging data). Playwright is
  already the E2E framework. No additional cost.
- **Alternative:** Chromatic — rejected (free tier only Chrome, ToS unclear on private repos, retention not published).

### Decision 2: Advisory in phase 1 (via continue-on-error, not skip)

- **Choice:** Report differences but don't block until maxDiffPixels is calibrated. The job always runs (no skip);
  if precondition is not met, it reports ADVISORY via `continue-on-error: true` and does not fail the aggregator.
  The result is visible in the job summary.
- **Rationale:** maxDiffPixels requires calibration. A flaky gate gets removed. Kill-switch if staging can't be
  deterministic. Skipping the job would tiñe the strict aggregator (stage7-quality-complete has no authorized skips).
- **Alternative:** Blocking from day 1 — rejected (risk of permanent red, gate gets removed).
- **Alternative:** Skip the job — rejected (contradicts "strict, no skips" in stage7-quality-complete).

### Decision 3: Single renderer (Docker image)

- **Choice:** Use Playwright's Docker image as the single renderer for baseline generation and comparison.
- **Rationale:** Playwright docs: "For consistent screenshots, run tests in the same environment where the baseline
  screenshots were generated." Laptop rendering ≠ CI rendering.
- **Alternative:** Run on ubuntu-latest directly — rejected (inconsistent rendering).

## Risks / Trade-offs

- [Risk] Staging data may not be deterministic → Mitigation: kill-switch (remove job, keep Stage 4).
- [Risk] maxDiffPixels requires calibration → Mitigation: advisory phase 1.
- [Risk] Double baseline maintenance (Stage 4 + Stage 7) → Mitigation: only if justified.

## Migration Plan

1. Create visual regression test scripts in `e2e/` with toHaveScreenshot, páginas clave.
2. Add `quality-visual-regression` job to Stage 7 workflow (advisory).
3. Configure precondition (seed + clock + mask).
4. Add to `stage7-quality-complete` aggregator needs.
5. No database changes required.
