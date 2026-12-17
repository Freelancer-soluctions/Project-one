# RTM — ci-stage7-smoke-journeys

Change: `openspec/changes/ci-stage7-smoke-journeys/`
Contrato: `docs/ci-cd/stage7-e2e-regression.md`

| Requisito                       | Escenario                          | Task     | Código                                                                                  | Prueba / Evidencia                                     |
| ------------------------------- | ---------------------------------- | -------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Smoke tests con tag `@smoke`    | Identificables con `--grep @smoke` | 1.1, 1.3 | `e2e/tests/login.spec.js`, `dashboard.spec.js`, `logout.spec.js`, `orders-view.spec.js` | `npx playwright test --grep @smoke --list`             |
| Smoke tests son journeys        | Flujos críticos de usuario         | 1.1      | mismos specs (`@smoke`)                                                                 | Login, dashboard, logout, pedido de cliente            |
| Smoke corre primero (fail-fast) | Antes de la regresión              | 2.2, 2.4 | `deploy.yml` (`testing-smoke-journeys`, `testing-e2e-regression.needs`)                 | Inspección de workflow                                 |
| Fallo de smoke bloquea stage    | Agregador estricto                 | 2.1, 3.1 | `stage-aggregator-verdict.mjs` (`stage7-testing`)                                       | `stage-aggregator-verdict.test.mjs`                    |
| Distinto de Stage 6             | Jobs separados                     | 2.1, 3.2 | `deploy.yml` paso 6 (`deployment-smoke`) + `testing-smoke-journeys`                     | Inspección + `docs/ci-cd/stage7-e2e-regression.md` §2  |
| Suite acotada (< 5 min)         | 4 journeys `@smoke`                | 1.4, 3.3 | tags `@smoke` + timeout 15 min                                                          | Acotado por diseño; duración real pendiente de staging |
| Fixtures integrados             | Smoke consume datos aislados       | 1.2      | `e2e/fixtures/test-data.js` (`adminCredentials`)                                        | `test:fixtures`                                        |
| Modo remoto staging             | `E2E_REMOTE=true` + `BASE_URL`     | 2.3      | `e2e/playwright.config.js`                                                              | Inspección de config                                   |
| Artifact de resultados          | `evidence-smoke-journeys-<run_id>` | 2.5      | `deploy.yml` `upload-artifact`                                                          | Inspección de workflow                                 |
