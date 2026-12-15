# Tasks

## 1. Smoke test tagging

- [ ] 1.1 Identify critical user journeys and tag with @smoke
- [ ] 1.2 Integrate test-data fixtures
- [ ] 1.3 Verify playwright test grep @smoke
- [ ] 1.4 Verify smoke suite completes in under 5 minutes

## 2. Stage 7 workflow

- [ ] 2.1 Reconcile with existing step 7 in deploy.yml
- [ ] 2.2 Add testing-smoke-journeys job with grep @smoke
- [ ] 2.3 Define remote staging mode
- [ ] 2.4 Cross-change integration needs testing-smoke-journeys on e2e-regression
- [ ] 2.5 Add artifact upload for smoke test results

## 3. Verification

- [ ] 3.1 Run openspec validate
- [ ] 3.2 Verify smoke tests distinct from Stage 6
- [ ] 3.3 Verify smoke suite bounded
