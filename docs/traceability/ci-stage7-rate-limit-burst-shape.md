# RTM — ci-stage7-rate-limit-burst-shape

Change: `openspec/changes/ci-stage7-rate-limit-burst-shape/`
Contrato: `docs/ci-cd/stage7-security.md` §3 · `e2e/security/rate-limit-burst.js`

| Requisito                                | Escenario                                                            | Task     | Código                                                                                                                                                 | Prueba                                                                                               | Evidencia                                  |
| ---------------------------------------- | -------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Ráfaga = límite + margen, pocos segundos | `constant-arrival-rate`, rate = RATE_LIMIT + MARGIN, duración ≤ 10 s | 1.1, 1.4 | `e2e/security/rate-limit-burst.js` (`BURST_RATE = RATE_LIMIT + MARGIN`, `DURATION_SECONDS` acotado a 10)                                               | `api-security.test.mjs` (executor, rate/margen, tope 10 s)                                           | Script k6 + `k6-summary.json`              |
| Fuente única del límite                  | RATE_LIMIT desde rate-limit-parity; sin BURST_REQUESTS               | 1.2, 1.3 | `scripts/ci/rate-limit-parity.mjs` (`--out`, `extractBurstLimit`), `deploy.yml` (`RATE_LIMIT` desde `rateLimit`; `RATE_LIMIT_MARGIN`/`BURST_DURATION`) | `rate-limit-parity.test.mjs` (`--out` y extracción) + `api-security.test.mjs` (sin `BURST_REQUESTS`) | `rate-limit-parity.json` (`{ rateLimit }`) |
| Paridad bloquea ráfaga                   | Staging ≠ producción → falla antes de k6                             | 1.3      | `scripts/ci/rate-limit-parity.mjs` (step previo a k6 en `deploy.yml`)                                                                                  | `rate-limit-parity.test.mjs` (mismatch, `--out` no se escribe)                                       | Exit 1 antes de k6                         |
| Counter 429 + Threshold                  | `rate_limit_429` + `count>=1`, sin http_req_failed                   | 1.4      | `e2e/security/rate-limit-burst.js` (`Counter('rate_limit_429')`, threshold `count>=1`)                                                                 | `api-security.test.mjs` (Counter/threshold, ausencia http_req_failed)                                | `k6-summary.json` + `k6-output.log`        |
| Agregador stage7-security                | Sin modo nuevo                                                       | 2.1      | `deploy.yml` (`stage7-security-complete` ya existente), `stage-aggregator-verdict.mjs`                                                                 | `stage-aggregator-verdict.test.mjs`                                                                  | Aggregator sin cambios                     |
| Un solo archivo de ráfaga                | Modifica `e2e/security/rate-limit-burst.js`, sin test paralelo       | 1.1      | Solo `e2e/security/rate-limit-burst.js`                                                                                                                | `api-security.test.mjs` (único `*burst*` en `e2e/security/`)                                         | Sin archivo duplicado                      |
| Validación OpenSpec                      | `--strict`                                                           | 3.2      | `openspec/changes/ci-stage7-rate-limit-burst-shape/`                                                                                                   | `openspec validate ci-stage7-rate-limit-burst-shape --strict`                                        | Verde                                      |

## Notas

- Task 3.1 (corrida real contra staging con límite conocido y verificación del 429)
  queda pendiente: este entorno no tiene `STAGING_URL`, cuentas ni la config
  `vars.STAGING/PROD_RATE_LIMIT_CONFIG`.
- El límite se toma de `loginLimiter.max` de staging validado contra producción;
  `BURST_REQUESTS` fue eliminado del workflow.
