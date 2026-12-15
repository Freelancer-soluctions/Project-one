# Tasks

## 1. Playwright config

- [ ] 1.1 Add explicit projects array
- [ ] 1.2 Add Firefox and WebKit projects conditionally
- [ ] 1.3 Add JUnit reporter and trace
- [ ] 1.4 Add remote staging mode

## 2. Stage 7 workflow

- [ ] 2.1 Add testing-e2e-regression job
- [ ] 2.2 Configure job to run against staging URL
- [ ] 2.3 Add artifact upload
- [ ] 2.4 Set job timeout and retries
- [ ] 2.5 Add nightly cron trigger

## 3. Aggregators

- [ ] 3.1 Create stage7-testing-complete aggregator
- [ ] 3.2 Create stage7-acceptance-complete aggregator
- [ ] 3.3 Create stage7-complete global aggregator
- [ ] 3.4 Register modes in stage-aggregator-verdict.mjs

## 4. Documentation

- [ ] 4.1 Integrate test-data fixtures
- [ ] 4.2 Document browser policy
- [ ] 4.3 Update RTM

## 5. Verification

- [ ] 5.1 Run openspec validate
- [ ] 5.2 Verify no spec conflicts
- [ ] 5.3 Verify Cypress absent
