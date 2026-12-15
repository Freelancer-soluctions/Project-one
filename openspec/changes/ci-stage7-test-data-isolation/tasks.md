# Tasks

## 1. Fixtures implementation

- [ ] 1.1 Create `e2e/fixtures/test-data.ts` with Playwright `test.extend()` fixtures for dedicated user/tenant
- [ ] 1.2 Add teardown logic in `afterEach`/`afterAll` to clean up test data
- [ ] 1.3 Add unique ID generation (timestamp + random suffix) per run
- [ ] 1.4 Verify fixtures work in a sample test (create → verify → cleanup)

## 2. Stage 7 workflow — testing-test-data-fixture job

- [ ] 2.1 Add `testing-test-data-fixture` job to `.github/workflows/deploy.yml` (Stage 7) that verifies fixtures are available and functional
- [ ] 2.2 Verify job fails (fail-closed) if fixtures are broken or missing

## 3. Verification

- [ ] 4.1 Run `openspec validate ci-stage7-test-data-isolation` and verify all artifacts pass
- [ ] 4.2 Run a test with intentional failure to verify teardown cleans up data
- [ ] 3.3 Verify no data contamination between concurrent test runs
