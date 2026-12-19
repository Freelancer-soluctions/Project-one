# RTM — ci-stage7-api-security-testing

Change: `openspec/changes/ci-stage7-api-security-testing/`
Contrato: `docs/ci-cd/stage7-security.md` §3

| Requisito                            | Escenario                                     | Task          | Código                                                                                                 | Prueba                                                                     | Evidencia                                              |
| ------------------------------------ | --------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- | ------------------------------------------------------ |
| BOLA/BFLA dinámico A/B               | Job existe, bloquea y usa 2 cuentas           | 1.1, 3.1, 3.4 | `.github/workflows/deploy.yml` (`security-api-authz-ab`), `e2e/security/authz-ab.mjs`                  | `scripts/ci/api-security.test.mjs` (ok, 200 en vez de 403 falla)           | `evidence-security-api-authz-ab-<run_id>` (JUnit+JSON) |
| Matriz permitido y denegado          | 200/403/401 por rol × endpoint                | 1.2, 6.2      | `e2e/security/authz-matrix.json` (misma matriz Stage 4)                                                | `api-security.test.mjs` (cubre 200, 403, 401)                              | Casos A admin / B user / anónimo                       |
| Fail-closed authz                    | Sin cuentas/URL o acceso permitido → falla    | 1.3, 3.4      | `e2e/security/authz-ab.mjs` (`runAuthzSuite`, `validateAuthzTargets`)                                  | `api-security.test.mjs` (missing accounts/URL, BOLA 200)                   | Exit 1 y JUnit con failure                             |
| Fuera de Playwright testMatch        | Scripts en `e2e/security/`, no `e2e/tests`    | 1.4           | `e2e/security/authz-ab.mjs`, `e2e/playwright.config.js` (`testDir: './tests'`)                         | Inspección + `--list` de Playwright (no incluye security)                  | Sin descubrimiento por Stage 4                         |
| Rate-limit burst job                 | Job existe, bloquea, corre último             | 2.5, 3.2      | `deploy.yml` (`security-api-rate-limit-burst`, needs `security-api-authz-ab`)                          | `cloud-posture-workflow.test.mjs` (wiring)                                 | `evidence-security-api-rate-limit-burst-<run_id>`      |
| k6 Counter + Threshold               | Counter 429 + `count>=1`, sin http_req_failed | 2.1, 2.2, 6.3 | `e2e/security/rate-limit-burst.js`                                                                     | `api-security.test.mjs` (Counter/threshold y ausencia http_req_failed)     | Script k6 + summary/log                                |
| Endpoints sensibles                  | login, OTP, restablecer contraseña            | 2.1           | `e2e/security/rate-limit-burst.js` (`endpoints`: signin, verify-otp, forgot-password, change-password) | `api-security.test.mjs` (4 paths)                                          | Requests enviados; gaps de rutas documentados          |
| Paridad config rate-limit            | Staging = producción; mismatch bloquea        | 2.3, 6.4      | `scripts/ci/rate-limit-parity.mjs`, `deploy.yml` (`vars.STAGING/PROD_RATE_LIMIT_CONFIG`)               | `scripts/ci/rate-limit-parity.test.mjs` (match, mismatch, global ignorado) | Exit 1 antes de k6 si difiere                          |
| Cuenta/IP aislada y último del stage | Cuenta dedicada + orden                       | 2.4, 2.5      | `secrets.RATE_LIMIT_TEST_EMAIL`, runner efímero, `needs` chain                                         | Inspección workflow + docs §3                                              | `RATE_LIMIT_TEST_EMAIL` dedicado                       |
| Agregador estricto                   | `stage7-security-complete` incluye ambos      | 4.1           | `deploy.yml` (`stage7-security-complete.needs`), `stage-aggregator-verdict.mjs`                        | `stage-aggregator-verdict.test.mjs` (falla authz/rate-limit/skip)          | Agregador estricto                                     |
| Documentación / RTM                  | k6 mise, scripts en `e2e/security/`           | 5.1, 5.2      | `docs/ci-cd/stage7-security.md` §3, este RTM, `mise.toml`/`mise.lock` (`aqua:grafana/k6=2.4.0`)        | Revisión + `mise exec -- k6 version`                                       | Documentado                                            |
| Validación OpenSpec                  | `--strict`                                    | 6.1           | `openspec/changes/ci-stage7-api-security-testing/`                                                     | `openspec validate ci-stage7-api-security-testing --strict`                | Verde                                                  |

## Notas

- El job real contra staging no se ejecutó (sin `STAGING_URL` ni cuentas A/B/rate-limit).
  Los tests unitarios usan `fetch` simulado y verifican el fail-closed.
- La app actual no monta `forgot-password`/`change-password` (comentados en
  `apps/server/src/modules/auth/routes.ts`) ni un endpoint OTP: el script los
  envía igualmente y el 429 debe provenir de `loginLimiter`.
