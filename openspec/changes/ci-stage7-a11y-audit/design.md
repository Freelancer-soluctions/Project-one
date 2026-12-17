# Design

## Context

See proposal.md — Why. Stage 7 needs an Accessibility Audit post-deploy as ÚNICO dueño de accesibilidad.
Extends the Stage 4 baseline-ratchet (`ci-a11y-gate`) to the deployed environment with full roles and real data.

## Goals / Non-Goals

**Goals:**

- Implement `quality-a11y-audit` job in Stage 7 with axe-core, roles completos, datos reales.
- Host `stage7-quality-complete` aggregator (strict, no skips).
- Reuse Stage 4 baseline-ratchet (no duplicate baseline).
- Produce evidence via testInfo.attach for Acceptance record.

**Non-Goals:**

- No DAST Active Scan (separate change `ci-stage7-dast-active-scan`).
- No visual regression (separate change `ci-stage7-visual-regression`).
- No Lighthouse CI (moved to Stage 8).
- No content/brand review gate (item del checklist UAT).
- No duplicate of `ci-a11y-gate` (Stage 4, axe por PR, datos de prueba).

## Decisions

### Decision 1: Single job iterating roles (not matrix)

- **Choice:** One job that iterates all roles/pages, not a matrix job per role.
- **Rationale:** Each matrix job rounds up to the nearest minute and repeats setup (checkout, install, browsers). A single job avoids this cost. The caja documents this explicitly.
- **Alternative:** Matrix per role — rejected due to cost (per-job minute rounding + setup repetition).

### Decision 2: violationFingerprints snapshot (not exclude/disableRules)

- **Choice:** Use Playwright's violationFingerprints to tolerate existing violations and fail on new ones.
- **Rationale:** `exclude()` and `disableRules()` hide ALL violations in the subtree, including new ones. The snapshot approach only tolerates known violations.
- **Alternative:** `exclude()` — rejected because it hides new violations too.

### Decision 3: wcag22aa advisory (not blocking)

- **Choice:** Report wcag22aa violations but don't block. Block only on wcag2a/aa and wcag21a/aa for NEW violations.
- **Rationale:** EN 301 549 V4.1.1 (WCAG 2.2) is published but NOT yet cited under EAA. Target citation date: 22-ene-2027. Until then, wcag22aa is informational.
- **Alternative:** Block on wcag22aa — rejected because the standard is not yet legally required.

### Decision 4: Host of stage7-quality-complete

- **Choice:** This change creates `stage7-quality-complete` aggregator (strict, no skips).
- **Rationale:** Accessibility audit is the first QUALITY job in Stage 7; hosting the aggregator here ensures quality gate is central.
- **Alternative:** Separate aggregator change — rejected due to overhead.

## Risks / Trade-offs

- [Risk] axe only automates ~57% of violations (Deque) → Mitigation: manual checklist 2.2 is not optional.
- [Risk] Staging may not have deterministic data → Mitigation: use real staging data; if flaky, review.
- [Risk] Legal framework may change (EN 301 549 V4.1.1 citation) → Mitigation: rule to harden if client is public entity or EU.

## Migration Plan

1. Create accessibility test scripts in `e2e/` with axe-core, iterating roles/pages.
2. Add `quality-a11y-audit` job to Stage 7 workflow.
3. Create `stage7-quality-complete` aggregator (strict, no skips).
4. Register mode `stage7-quality` in `stage-aggregator-verdict.mjs` with tests.
5. Add `stage7-quality-complete` to `stage7-complete` needs (cross-change coordination).
6. No database changes required.
