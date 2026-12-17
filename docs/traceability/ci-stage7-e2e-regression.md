# RTM — ci-stage7-e2e-regression

Change: `openspec/changes/ci-stage7-e2e-regression/`
Contrato: `docs/ci-cd/stage7-e2e-regression.md`

| Requisito                      | Escenario                         | Task     | Código                                                         | Prueba                                                 | Evidencia                                    |
| ------------------------------ | --------------------------------- | -------- | -------------------------------------------------------------- | ------------------------------------------------------ | -------------------------------------------- |
| Full E2E regression en Stage 7 | Merge a main                      | 2.1, 2.2 | `.github/workflows/deploy.yml` (`testing-e2e-regression`)      | `npm run test:scripts` (agregador)                     | Job en `stage7-testing-complete`             |
| Full E2E regression en Stage 7 | Cron nocturna                     | 2.5      | `.github/workflows/stage7-e2e-regression-nightly.yml`          | Inspección de `on.schedule.cron`                       | JUnit + traces de nightly                    |
| Full E2E regression en Stage 7 | No corre en cada PR               | 2.1      | trigger `deploy.yml` (push main)                               | Inspección de workflow                                 | Solo `@smoke`/regresión post-deploy          |
| Single framework Playwright    | Sin Cypress                       | 5.3      | `e2e/package.json`                                             | Búsqueda Cypress en manifests                          | Sin dependencia Cypress                      |
| Browser policy evidence-gated  | Chromium siempre                  | 1.1, 1.2 | `e2e/playwright.config.js` (`browsers`)                        | `--list` / config                                      | Chromium en `projects`                       |
| Browser policy evidence-gated  | Firefox/WebKit solo con evidencia | 1.2      | `e2e/playwright.config.js` (`E2E_BROWSERS`)                    | Config + `docs/ci-cd/stage7-e2e-regression.md` §3      | Default `chromium`                           |
| Browser policy evidence-gated  | WebKit ≠ Safari                   | 4.2      | `docs/ci-cd/stage7-e2e-regression.md` §3                       | Revisión de documento                                  | Nota explícita                               |
| Evidencia como artifact        | JUnit subido                      | 1.3, 2.3 | `playwright.config.js` reporter + `upload-artifact`            | Inspección de workflow                                 | `evidence-e2e-regression-<run_id>`           |
| Evidencia como artifact        | Traces en fallo                   | 1.3, 2.3 | `trace: 'on-first-retry'` + upload `if: failure()`             | Inspección de workflow                                 | `evidence-e2e-regression-traces-<run_id>`    |
| Agregador estricto             | Falla si regresión falla          | 3.1, 3.4 | `scripts/ci/stage-aggregator-verdict.mjs` (`stage7-testing`)   | `stage-aggregator-verdict.test.mjs` (Stage 7)          | `stage7-testing-complete`                    |
| Agregadores globales           | deadline/fallo global             | 3.2, 3.3 | `deploy.yml` (`stage7-acceptance-complete`, `stage7-complete`) | `stage-aggregator-verdict.test.mjs`                    | Verdes solo si todos los needs son `success` |
| Integración de fixtures        | Regresión consume fixtures        | 4.1      | `e2e/fixtures/test-data.js` + specs                            | `e2e/tests/test-data-fixture.spec.js`, `test:fixtures` | `adminCredentials()` en specs                |
| Sin conflictos de spec         | `openspec validate --strict`      | 5.1, 5.2 | `openspec/changes/ci-stage7-e2e-regression/`                   | `openspec validate`                                    | Validación verde                             |

## Notas

- `needs: governance-ci-budget-check` (D6) queda pendiente hasta implementar
  `ci-stage7-ci-budget-guard`; el job no existe todavía y un `needs` a un job inexistente
  invalida el workflow. Se añade cuando exista.
- `stage7-acceptance-complete` recibirá `governance-acceptance-record` en
  `ci-stage7-acceptance-record`; `stage7-testing-complete` recibirá
  `governance-ci-budget-check` y `monitoring-synthetic-probe` en sus changes.
