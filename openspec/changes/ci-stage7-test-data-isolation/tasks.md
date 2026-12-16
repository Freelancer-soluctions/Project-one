# Tasks

## 1. Fixtures implementation

- [ ] 1.1 Create e2e/fixtures/test-data.ts with Playwright test.extend
- [ ] 1.2 Add teardown logic in afterEach/afterAll
- [ ] 1.3 Add unique ID generation
- [ ] 1.4 Verify fixtures work in sample test

## 2. Stage 7 workflow

- [ ] 2.1 Add testing-test-data-fixture job
- [ ] 2.2 Verify job fails fail-closed if fixtures broken

## 3. Verification

- [ ] 3.1 Run openspec validate
- [ ] 3.2 Run test with intentional failure to verify teardown
- [ ] 3.3 Verify no data contamination between concurrent runs
