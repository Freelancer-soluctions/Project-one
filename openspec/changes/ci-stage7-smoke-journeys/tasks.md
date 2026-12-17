# Tasks

## 1. Smoke test tagging

- [x] 1.1 Identify critical user journeys and tag with @smoke → login válido (`login.spec.js`), dashboard (`dashboard.spec.js`), logout (`logout.spec.js`) y pedido de cliente (`orders-view.spec.js`) con `@smoke`.
- [x] 1.2 Integrate test-data fixtures → specs importan `adminCredentials()` de `e2e/fixtures/test-data.js` (env `E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD`, fallback seed local); `test:fixtures` valida el fixture.
- [x] 1.3 Verify playwright test grep @smoke → `npx playwright test --grep @smoke --list` lista 4 tests (verificado local).
- [ ] 1.4 Verify smoke suite completes in under 5 minutes → **BLOQUEADO (externo)**: requiere staging desplegado; la suite queda acotada a 4 journeys y el job tiene `timeout-minutes: 15`.

## 2. Stage 7 workflow

- [x] 2.1 Reconcile with existing step 7 in deploy.yml → el paso 7 de `deploy-staging` se renombra a `Run API smoke tests (staging)` (API smoke de contrato, `apps/server`); la Smoke Suite de Stage 7 corre en el job aparte `testing-smoke-journeys`.
- [x] 2.2 Add testing-smoke-journeys job with grep @smoke → `.github/workflows/deploy.yml` (`testing-smoke-journeys`, `npx playwright test --grep @smoke`).
- [x] 2.3 Define remote staging mode → `e2e/playwright.config.js` (`E2E_REMOTE=true` desactiva `webServer`, `BASE_URL` = `secrets.STAGING_URL`).
- [x] 2.4 Cross-change integration needs testing-smoke-journeys on e2e-regression → `testing-e2e-regression.needs: [testing-smoke-journeys]` (fail-fast).
- [x] 2.5 Add artifact upload for smoke test results → `evidence-smoke-journeys-<run_id>` (JUnit `reports/junit-e2e-smoke.xml` + `reports/test-results-smoke`).

## 3. Verification

- [x] 3.1 Run openspec validate → `openspec validate ci-stage7-smoke-journeys --strict` en verde.
- [x] 3.2 Verify smoke tests distinct from Stage 6 → paso 6 `deployment-smoke.mjs` (health/digest/migraciones) y job `testing-smoke-journeys` (journeys) son separados; documentado en `docs/ci-cd/stage7-e2e-regression.md` §2.
- [ ] 3.3 Verify smoke suite bounded → **BLOQUEADO (externo)**: duración real requiere staging; acotada por diseño a 4 journeys `@smoke`, sin crecimiento no revisado.
