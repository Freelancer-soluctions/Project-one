# Design

## Context

See proposal.md — Why. The Stage 7 E2E tests need isolated test data. The standard pattern is per-tenant/per-run
isolation with mandatory teardown.

## Goals / Non-Goals

**Goals:**

- Provide reusable fixtures for Stage 7 E2E tests (regression, smoke, synthetic).
- Ensure data isolation per test run with unique IDs.
- Guarantee cleanup (teardown) even on test failure.

**Non-Goals:**

- No Prisma schema changes.
- No new database tables.
- No changes to UAT manual test data.

## Decisions

### Decision 1: Fixtures in Playwright (not external service)

- **Choice:** Implement fixtures as Playwright `test.extend()` fixtures in `e2e/fixtures/`.
- **Rationale:** Playwright's fixture system handles setup/teardown lifecycle automatically, including on failure.
- **Alternative:** External test data service — rejected due to complexity for this project scale.

### Decision 2: Unique IDs per run

- **Choice:** Use `Date.now()` + random suffix for unique tenant/user IDs per run.
- **Rationale:** Prevents collisions between concurrent runs. Simple and sufficient.
- **Alternative:** UUID — overkill for this use case.

## Risks / Trade-offs

- [Risk] Teardown may fail if test crashes hard → Mitigation: use `afterEach` with try/catch.
- [Risk] Fixtures may become complex → Mitigation: keep minimal, only what tests need.

## Migration Plan

1. Create `e2e/fixtures/test-data.ts` with Playwright fixtures.
2. Add teardown logic in `afterEach`/`afterAll`.
3. Update Playwright config to use fixtures.
4. No database migration needed.
