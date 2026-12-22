# Stage 7 — E2E Regression, Smoke Journeys y datos aislados

Cubre los changes `ci-stage7-e2e-regression`, `ci-stage7-smoke-journeys` y
`ci-stage7-test-data-isolation`. Budget guard, synthetic monitoring y acceptance
record se documentan en `docs/ci-cd/stage7-governance.md`. Seguridad (DAST/API Security/Prowler) se
documenta en `docs/ci-cd/stage7-security.md`. Los jobs viven en
`.github/workflows/deploy.yml` (Stage 7 post-deploy) y se agregan en
`stage7-testing-complete` / `stage7-acceptance-complete` /
`stage7-security-complete` / `stage7-complete` (veredictos estrictos, sin skips
autorizados).

## 1. Jobs de Stage 7

| Job (deploy.yml)               | Qué hace                                                              | needs                                                       | Evidencia                                                     |
| ------------------------------ | --------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------- |
| `governance-ci-budget-check`   | Presupuesto de CI (público pass-through; privado $12/mes ≈ 2.000 min) | —                                                           | Falla en cerrado si se agota o no puede leer uso/visibilidad  |
| `monitoring-synthetic-probe`   | Valida scaffolding/frecuencia de synthetic monitoring (Stage 11)      | `governance-ci-budget-check`                                | Falla en cerrado si workflow/frecuencia/`@smoke`/fixtures mal |
| `testing-test-data-fixture`    | Valida fixtures aislados (`node --test` + sample Playwright)          | —                                                           | Falla en cerrado si fixtures/teardown se rompen               |
| `testing-smoke-journeys`       | `playwright test --grep @smoke` contra staging (modo remoto)          | `deploy-staging`                                            | `evidence-smoke-journeys-<run_id>` (JUnit+traces)             |
| `testing-e2e-regression`       | Suite Playwright completa contra staging (modo remoto)                | `testing-smoke-journeys`, `governance-ci-budget-check`      | `evidence-e2e-regression-<run_id>` (JUnit) + traces en fallo  |
| `governance-acceptance-record` | UAT `@RN-xxx` + checklist firmado → `acceptance-record.json`          | `testing-e2e-regression` (Environment `staging-acceptance`) | `acceptance-record-<run_id>` (90 días)                        |

- `testing-e2e-regression` tiene `needs: [testing-smoke-journeys, governance-ci-budget-check]`
  (fail-fast + gate preventivo): si un smoke o el presupuesto fallan, la regresión no corre y
  `stage7-testing-complete` queda rojo.
- Regresión completa: en merge a `main` (deploy.yml) y nightly con
  `.github/workflows/stage7-e2e-regression-nightly.yml` (`cron: 0 2 * * *`). No corre en cada PR.
- `stage7-testing-complete` incluye `governance-ci-budget-check` y `monitoring-synthetic-probe`;
  `stage7-acceptance-complete` incluye `governance-acceptance-record`; Stage 9 (`deploy-production`)
  consume el acceptance record. Ver `docs/ci-cd/stage7-governance.md`.

## 2. Smoke Suite vs Deployment Smoke Test

- Stage 6 (`deploy-staging` paso 6, `scripts/ci/deployment-smoke.mjs`): health, `/ready`,
  digest, migraciones, TLS. Verifica que el deploy aterrizó.
- Stage 7 (`testing-smoke-journeys`): journeys de usuario (`@smoke`) en Playwright. Login,
  dashboard, logout y editor de pedido de cliente. Objetivo: < 5 min (4 tests `@smoke`).
- **`@smoke-prod` (Stage 10 TESTING):** subconjunto de `@smoke` restringido a journeys **solo lectura**
  (sin crear datos permanentes ni disparar facturación/notificaciones/correos). Se ejecuta contra producción
  por la ruta pública real tras el 100% promovido + invalidación de CDN. Tag propio para que Stage 10 pueda
  seleccionarlos con `--grep @smoke-prod` sin tocar la suite de staging. Ver
  `docs/ci-cd/ci-cd-pipeline-empresarial.md` §14.10. Los specs `@smoke-prod` deben pasar el guard estático
  no-write de Stage 10. Config dedicada `e2e/playwright.smoke-prod.config.js` (retries 0, trace
  `retain-on-failure`, reporter JUnit, fail-fast) y spec `e2e/tests/production-smoke.spec.js`; guion:
  `docs/ci-cd/stage10-production-smoke.md`.
- El paso 7 histórico de `deploy-staging` ejecuta `apps/server` `npm run test:smoke` (API smoke
  de contrato). Se mantiene separado y renombrado como API smoke, no es un journey de usuario.

## 3. Política de navegadores (evidence-gated)

- **Chromium siempre**: `e2e/playwright.config.js` siempre incluye el proyecto `chromium`.
- **Firefox / WebKit solo con evidencia**: se activan listándolos en `E2E_BROWSERS`
  (variable de repo `vars.E2E_BROWSERS` en CI, por defecto `chromium`). Evidencia válida:
  analítica por encima del umbral acordado o requisito contractual. Sin evidencia, no se añade.
- **WebKit de Playwright NO certifica Safari real**: Safari requiere pruebas manuales o
  dispositivos reales. Playwright WebKit es solo un proxy de motor.
- **Un solo framework**: Playwright. Cypress no se usa como alternativa (evita doble
  mantenimiento de suites).

## 4. Modo remoto en Playwright

`e2e/playwright.config.js` lee:

| Variable                                 | Uso                                                          |
| ---------------------------------------- | ------------------------------------------------------------ |
| `E2E_REMOTE=true`                        | Desactiva `webServer` (la app ya está desplegada en staging) |
| `BASE_URL`                               | URL desplegada (secreto `STAGING_URL`)                       |
| `E2E_BROWSERS`                           | Lista separada por comas; Chromium siempre incluido          |
| `E2E_REPORT_FILE`                        | Ruta del JUnit (regresión o smoke)                           |
| `E2E_OUTPUT_DIR`                         | Directorio de traces/screenshots (`reports/test-results-*`)  |
| `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD` | Credenciales de staging (fallback: seed local)               |

## 5. Datos de prueba aislados

`e2e/fixtures/test-data.js` exporta helpers y fixtures (`test.extend`):

- `createRunId()`: `Date.now()` en base36 + sufijo aleatorio. Único por run/test.
- `testTenant`: identidad de test aislada (id, email, password, name) con namespace propio;
  no se comparte con UAT ni entre tests.
- `testData`: registro de recursos con `track()`; el teardown corre al terminar el test
  (pasa o falla) en orden inverso y captura errores por recurso para no saltarse el resto.
- `adminCredentials()`: credenciales configurables por `E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD`
  (fallback `admin@gmail.com` / `123456` del seed local). Lo consumen los specs de journeys.
- Nota: el proyecto es single-tenant; "tenant" es aquí la identidad aislada de test.

## 6. Agregadores

`scripts/ci/stage-aggregator-verdict.mjs` registra tres modos estrictos (ningún skip
autorizado):

- `stage7-testing` → job `stage7-testing-complete`
- `stage7-acceptance` → job `stage7-acceptance-complete`
- `stage7-complete` → job `stage7-complete`

Los jobs de governance (`governance-ci-budget-check`, `monitoring-synthetic-probe`,
`governance-acceptance-record`) ya están en los `needs` de los agregadores y de
`testing-e2e-regression`. Ver `docs/ci-cd/stage7-governance.md`.

`stage7-security-complete` agrega `security-dast-active-scan`,
`security-api-authz-ab` y `security-api-rate-limit-burst` (estricto); Prowler es
advisory y vive en `scheduled-security.yml` fuera del agregador. Ver
`docs/ci-cd/stage7-security.md`.
