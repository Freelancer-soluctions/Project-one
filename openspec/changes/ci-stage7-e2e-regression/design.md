# Design

## Context

See proposal.md — Why. The `ci-e2e` spec already declares that full E2E regression belongs to Stage 7. Stage 4
only runs the `@critical` subset (`ci-e2e-ephemeral-critical`). The Stage 7 post-deploy workflow (`deploy.yml`)
needs a new job `testing-e2e-regression` that runs the complete Playwright suite against the deployed environment.

## Goals / Non-Goals

**Goals:**

- Implement `testing-e2e-regression` job in Stage 7 post-deploy workflow.
- Define browser policy: Chromium always; Firefox/WebKit only with evidence.
- Produce JUnit + traces as artifacts for Acceptance record.
- Formalize single-framework policy (Playwright only, no Cypress).

**Non-Goals:**

- Not activating the Stage 4 `e2e` job (remains `if: false`).
- Not implementing synthetic monitoring (separate change).
- Not implementing UAT/acceptance record (separate change).
- Not implementing test data isolation (separate change).

## Decisions

### Decision 1: Job location in Stage 7 post-deploy workflow

- **Choice:** Add `testing-e2e-regression` to `.github/workflows/deploy.yml` in Stage 7 (post-deploy).
- **Rationale:** The regression needs the deployed environment (staging) to run against. It cannot run pre-build.
- **Alternative:** Run as separate workflow triggered by `workflow_run` from Deploy Staging — rejected because it
  complicates the aggregator chain.

### Decision 2: Browser matrix via Playwright projects

- **Choice:** Use Playwright `projects` in `playwright.config.js` with Chromium always enabled. Firefox and WebKit
  projects are conditionally enabled via environment variable `E2E_BROWSERS` (default: `chromium`).
- **Rationale:** Playwright docs recommend explicit `projects` array for deterministic browser sets. Evidence-gated
  activation avoids running browsers without justification.
- **Alternative:** Always run all three browsers — rejected due to cost and lack of evidence for Firefox/WebKit usage.

### Decision 3: CI budget verification via job duration

- **Choice:** The `governance-ci-budget-check` job (from `ci-stage7-ci-budget-guard`) verifies that the
  `testing-e2e-regression` job duration (rounded up to nearest minute) does not exceed remaining budget.
- **Rationale:** GitHub Actions pricing is per-minute with rounding up. The guard prevents budget exhaustion.
- **Alternative:** No budget check — rejected because the user explicitly requires blocking from day 1.

### Decision 4: Evidence collection via Playwright reporters

- **Choice:** Use Playwright's built-in JUnit reporter (`reporter: [['junit', { outputFile: '...' }]`) and
  `trace: 'on-first-retry'` for traces. Upload both as workflow artifacts.
- **Rationale:** Playwright docs recommend JUnit for CI integration and traces for debugging failures.
- **Alternative:** Custom reporters — rejected due to maintenance overhead.

### Decision 5: Single framework (Playwright)

- **Choice:** Remove Cypress from the project entirely. Playwright handles all E2E testing.
- **Rationale:** One framework reduces maintenance, avoids double test suites, and Playwright already covers all
  needed browsers.
- **Alternative:** Keep both — rejected due to maintenance overhead and user's explicit decision.

### Decision 6: Budget integration via needs dependency

- **Choice:** `testing-e2e-regression` has `needs: governance-ci-budget-check` (from `ci-stage7-ci-budget-guard`).
- **Rationale:** The budget guard must pass before the expensive E2E regression runs. This prevents budget exhaustion.
- **Alternative:** Run budget check after regression — rejected because it's corrective, not preventive.

### Decision 7: Remote/staging mode for Playwright

- **Choice:** Disable `webServer` and override `baseURL` via `BASE_URL` env var when running against deployed environment.
- **Rationale:** Playwright's `webServer` starts dev servers locally; in CI against staging, we need to connect to the deployed URL instead.
- **Alternative:** Separate config file — rejected due to duplication; env var is simpler.

## Risks / Trade-offs

- [Risk] Full E2E regression may take >10 min → Mitigation: run on merge/nocturna, not on every PR.
- [Risk] Firefox/WebKit may have flakiness in CI → Mitigation: only activate with evidence.
- [Risk] Playwright traces can be large → Mitigation: upload only on failure, 7-day retention.
- [Risk] Stage 7 depends on Stage 6 (staging deploy) → Mitigation: `needs: deploy-staging` in workflow.

## Migration Plan

1. Add `testing-e2e-regression` job to `.github/workflows/deploy.yml` (Stage 7).
2. Configure Playwright `projects` in `e2e/playwright.config.js`.
3. Add `governance-ci-budget-check` as dependency (from `ci-stage7-ci-budget-guard`).
4. Upload JUnit + traces as artifacts.
5. Update `stage7-testing-complete` aggregator to include new job.
6. No database changes required.

## Open Questions

None — all decisions are resolved.
