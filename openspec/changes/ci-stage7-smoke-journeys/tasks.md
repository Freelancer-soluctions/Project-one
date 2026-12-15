# Tasks

## 1. Smoke test tagging

- [ ] 1.1 Identify critical user journeys in `e2e/` and tag them with @smoke
- [ ] 1.2 Integrate test-data fixtures: update smoke tests to use fixtures from `ci-stage7-test-data-isolation`; verify no hardcoded test data
- [ ] 1.3 Verify `npx playwright test --grep @smoke` runs only tagged tests
- [ ] 1.4 Verify smoke suite completes in < 5 minutes

## 2. Stage 7 workflow — smoke job and reconciliation

- [ ] 2.1 Reconcile with existing step 7 in `deploy.yml` (`npm run test:smoke`, apps/server): determine if it is replaced by `testing-smoke-journeys` or coexists; document decision
- [ ] 2.2 Add `testing-smoke-journeys` job to `.github/workflows/deploy.yml` (Stage 7) with `--grep @smoke` against staging URL
- [ ] 2.3 Define remote/staging mode for smoke (disable `webServer`, override `baseURL` via `BASE_URL`)
- [ ] 2.4 (cross-change integration) Ensure `testing-e2e-regression` job has `needs: testing-smoke-journeys` (fail-fast) — this modifies the job created by `ci-stage7-e2e-regression`; coordinate implementation order
- [ ] 2.5 Add artifact upload for smoke test results

## 3. Verification

- [ ] 4.1 Run `openspec validate ci-stage7-smoke-journeys` and verify all artifacts pass
- [ ] 4.2 Verify smoke tests are distinct from Stage 6 deployment smoke tests
- [ ] 3.3 Verify smoke suite is bounded (< 5 min)
