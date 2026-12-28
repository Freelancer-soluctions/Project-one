# Tasks

## 1. Playwright config

- [x] 1.1 Add explicit projects array → `e2e/playwright.config.js` (`projects` explícito, Chromium siempre).
- [x] 1.2 Add Firefox and WebKit projects conditionally → `E2E_BROWSERS` (default `chromium`; solo añade `firefox`/`webkit` si se listan, evidence-gated).
- [x] 1.3 Add JUnit reporter and trace → reporter `list` + `junit` (`E2E_REPORT_FILE`) y `trace: 'on-first-retry'`.
- [x] 1.4 Add remote staging mode → `E2E_REMOTE=true` desactiva `webServer` y usa `BASE_URL`.

## 2. Stage 7 workflow

- [x] 2.1 Add testing-e2e-regression job → `.github/workflows/deploy.yml` (`testing-e2e-regression`).
- [x] 2.2 Configure job to run against staging URL → `BASE_URL` = `secrets.STAGING_URL`, `E2E_REMOTE=true`, precheck fail-closed si falta `STAGING_URL`.
- [x] 2.3 Add artifact upload → `evidence-e2e-regression-<run_id>` (JUnit, `if: always()`) y `evidence-e2e-regression-traces-<run_id>` (`if: failure()`).
- [x] 2.4 Set job timeout and retries → `timeout-minutes: 30`; retries `CI ? 2 : 0` (config) / `E2E_RETRIES`.
- [x] 2.5 Add nightly cron trigger → `.github/workflows/stage7-e2e-regression-nightly.yml` (`cron: '0 2 * * *'`, job `testing-e2e-regression`); separado de deploy.yml para no disparar deploys nocturnos.

## 3. Aggregators

- [x] 3.1 Create stage7-testing-complete aggregator → job en `deploy.yml` (`needs: testing-test-data-fixture, testing-smoke-journeys, testing-e2e-regression`, modo `stage7-testing` estricto).
- [x] 3.2 Create stage7-acceptance-complete aggregator → job en `deploy.yml` (`needs: [stage7-testing-complete]`, modo `stage7-acceptance` estricto); `governance-acceptance-record` se añade cuando exista `ci-stage7-acceptance-record`.
- [x] 3.3 Create stage7-complete global aggregator → job en `deploy.yml` (`needs: [stage7-testing-complete, stage7-acceptance-complete]`, modo `stage7-complete`).
- [x] 3.4 Register modes in stage-aggregator-verdict.mjs → `stage7-testing`, `stage7-acceptance`, `stage7-complete` en `DISABLED_JOBS`/`MODE_LABELS` + tests nuevos en `stage-aggregator-verdict.test.mjs`.

## 4. Documentation

- [x] 4.1 Integrate test-data fixtures → specs consumen `adminCredentials()` de `e2e/fixtures/test-data.js`; fixtures reutilizables por smoke/regresión demuestran aislamiento (`test:fixtures`).
- [x] 4.2 Document browser policy → `docs/ci-cd/stage7-e2e-regression.md` §3 (Chromium siempre, Firefox/WebKit evidence-gated, WebKit ≠ Safari, Playwright único framework).
- [x] 4.3 Update RTM → `docs/traceability/ci-stage7-e2e-regression.md`.

## 5. Verification

- [x] 5.1 Run openspec validate → `openspec validate ci-stage7-e2e-regression --strict` en verde.
- [x] 5.2 Verify no spec conflicts → `openspec validate --specs --strict` y validación del change sin conflictos.
- [x] 5.3 Verify Cypress absent → sin dependencia Cypress en `package.json`, `apps/*/package.json` ni `e2e/package.json`.
