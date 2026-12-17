# RTM — ci-stage7-test-data-isolation

Change: `openspec/changes/ci-stage7-test-data-isolation/`
Contrato: `docs/ci-cd/stage7-e2e-regression.md` §5

| Requisito                           | Escenario                                | Task     | Código                                                      | Prueba / Evidencia                                  |
| ----------------------------------- | ---------------------------------------- | -------- | ----------------------------------------------------------- | --------------------------------------------------- |
| Tenant de test dedicado             | Usuario/tenant propio, no compartido UAT | 1.1, 1.3 | `e2e/fixtures/test-data.js` (`testTenant`, `uniqueEmail`)   | `test-data.test.mjs`, `test-data-fixture.spec.js`   |
| Aislamiento entre runs concurrentes | IDs únicos por run                       | 1.3      | `createRunId` (Date.now base36 + sufijo aleatorio)          | `test-data.test.mjs` (100 IDs únicos)               |
| Creación y limpieza por test        | Datos creados/limpiados por el test      | 1.1, 1.2 | `createTestDataManager` (`track`, `cleanupAll`)             | `test-data-fixture.spec.js` (afterAll limpia 2)     |
| Sin datos huérfanos                 | Fallo a mitad de test                    | 1.2      | teardown de fixture + `try/catch` por recurso               | `test-data.test.mjs` (continúa tras fallo)          |
| Sin datos compartidos con UAT       | Datos UAT separados                      | 1.1      | namespace `tenant-<runId>-<rand>@example.com`               | Revisión + `docs/ci-cd/stage7-e2e-regression.md` §5 |
| Fixtures reutilizables              | Smoke, regresión y synthetic lo consumen | 1.1, 1.4 | `e2e/fixtures/test-data.js` y `test.extend`                 | Consumido por specs de smoke/regresión              |
| Agregador estricto (fixture job)    | Falla si fixture falla                   | 2.1, 2.2 | `deploy.yml` `testing-test-data-fixture` + `stage7-testing` | `stage-aggregator-verdict.test.mjs`                 |
| Verificación                        | `openspec validate --strict`             | 3.1      | `openspec/changes/ci-stage7-test-data-isolation/`           | Validación verde                                    |

## Notas

- El proyecto es single-tenant; el "tenant" de test se materializa como identidad aislada
  por test (email/namespace únicos) en lugar de una tabla `tenants` inexistente.
- El archivo se implementó como `e2e/fixtures/test-data.js` (el workspace `e2e` es JS puro,
  lint y specs en `.js`).
