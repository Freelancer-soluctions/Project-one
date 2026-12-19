# Stage 8 — Load Test Gate (k6)

Cubre el change `ci-stage8-load-test-gate`. Gate por release candidate contra
staging, con ratchet **warn-only ≤3 corridas** y salida `summary.json` +
`baseline.json` para Stages 9, 10 y 11. Una sola herramienta de carga: k6
(`aqua:grafana/k6@2.4.0` vía mise, sin Locust; no se usa `grafana/k6-action`,
archivado).

## 1. Jobs

- `performance-perf-smoke` (deploy.yml, tras `stage7-complete`):
  - Valida sintaxis (`node --check`) de `perf-smoke.js` y `load-test.js`.
  - Carga mínima: `e2e/performance/perf-smoke.js` (1 VU, 10 s) contra
    `secrets.STAGING_URL` + `vars.AUTOSCALING_LOAD_PATH`. Fail-closed si falta
    alguno.
  - Artefacto `evidence-performance-perf-smoke-<run_id>`.
- `performance-load-test-gate`:
  - `needs: [performance-perf-smoke]`,
    `if: always() && needs.performance-perf-smoke.result == 'success'`.
  - Si el perf smoke falla, el load gate se salta y `stage8-performance-complete`
    falla (no se promueve el deploy).
  - Ejecuta `e2e/performance/load-test.js`. El exit code de k6 (99) es
    diagnóstico; si falta `summary.json`, falla (fail-closed).
- `stage8-performance-complete.needs` incluye `performance-perf-smoke`,
  `performance-load-test-gate` y `performance-autoscaling-validation`. Ningún
  skip de estos jobs está autorizado.

## 2. Load test (k6)

- Executor `constant-arrival-rate` (modelo abierto), duración 5–60 min
  (`LOAD_TEST_DURATION_SECONDS`, default 300; el script acota a [300, 3600]).
- `preAllocatedVUs` / `maxVUs` desde `LOAD_TEST_VUS` / `LOAD_TEST_MAX_VUS`.
- Thresholds:
  - p95: `http_req_duration p(95) < LOAD_TEST_P95_MS` (default 500).
  - Error rate: `http_req_failed rate < LOAD_TEST_ERROR_RATE` (default 0.05) con
    `abortOnFail: true` y `delayAbortEval: '30s'` (corte de seguridad).
  - `dropped_iterations count==0`: si > 0 la corrida es **INVÁLIDA** (la tasa no
    se sostuvo) y no gatea.
  - 429: Counter propio `http_429` (no `http_req_failed`, que usa
    `expectedStatuses(..., 429)`), threshold `count==0`.
- `handleSummary` escribe `summary.json` en `PERF_SUMMARY_PATH`.

## 3. Veredicto y ratchet

`scripts/ci/load-gate-verdict.mjs` lee `summary.json` y emite:

- `load-verdict.json`: `PASS | FAIL | WARN-ONLY | INVALID`.
- `baseline.json`: `{version, commit, generatedAt, status, successfulRuns,
metrics, thresholds}` (artefacto `evidence-performance-load-gate-<run_id>`,
  `if: always()`, retención 30 días).

Reglas:

| Caso                              | Resultado                   | Exit |
| --------------------------------- | --------------------------- | ---- |
| p95, error rate, dropped y 429 OK | PASS (suma corrida exitosa) | 0    |
| Fallo con < 3 corridas exitosas   | WARN-ONLY (no bloquea)      | 0    |
| Fallo con ≥ 3 corridas exitosas   | FAIL (bloquea)              | 1    |
| Umbrales PRD/NFR ausentes         | WARN-ONLY                   | 0    |
| `dropped_iterations > 0`          | INVALID (no gatea, no suma) | 0    |
| `summary.json` ausente/inválido   | FAIL (fail-closed)          | 1    |

El contador de corridas exitosas se pasa al script con
`vars.LOAD_GATE_PRIOR_RUNS` (default 0) y queda registrado en `baseline.json`.

## 4. Variables

| Nombre                                | Uso                                      |
| ------------------------------------- | ---------------------------------------- |
| `AUTOSCALING_LOAD_PATH`               | endpoint objetivo (obligatorio)          |
| `LOAD_TEST_RATE`                      | tasa de llegada por segundo (default 20) |
| `LOAD_TEST_DURATION_SECONDS`          | duración 300–3600 (default 300)          |
| `LOAD_TEST_P95_MS`                    | umbral PRD/NFR p95 (default 500)         |
| `LOAD_TEST_ERROR_RATE`                | umbral PRD/NFR error rate (default 0.05) |
| `LOAD_TEST_VUS` / `LOAD_TEST_MAX_VUS` | dimensionado de VUs                      |
| `LOAD_GATE_PRIOR_RUNS`                | corridas exitosas previas (ratchet)      |
| `secrets.STAGING_URL`                 | base URL de staging                      |

## 5. Pruebas

`scripts/ci/load-gate.test.mjs`: contrato del script k6, smoke, veredicto
PASS/FAIL/WARN-ONLY/INVALID, ratchet de 3 corridas, 429 propio, fail-closed sin
summary, baseline, CLI y wiring del workflow/agregador.

## 6. Pendiente externo

La corrida real de k6 contra staging (task 3.1) no se ejecuta en este entorno;
la verificación es unitaria y estática.
