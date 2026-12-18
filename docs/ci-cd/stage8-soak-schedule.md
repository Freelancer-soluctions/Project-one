# Stage 8 — Soak Testing k6 programado

Cubre el change `ci-stage8-soak-schedule`. **Bloqueante** en su corrida
(presencia de evidencia + job); los thresholds de deriva son advisory
time-boxed hasta derivar el working-set definitivo.

## 1. Cadencia y workflow

`.github/workflows/stage8-soak.yml` (workflow aparte para no añadir
`schedule:` a `deploy.yml`):

- `schedule: cron '0 3 * * 0'` (semanal, domingo 03:00 UTC).
- `workflow_dispatch` para pre-release (`duration_seconds`, `rate`,
  `version_line`).
- Job `performance-soak`, `timeout-minutes: 360` (<= 6 h). Si
  `SOAK_DURATION_SECONDS > 21600` o `<= 0`, el job falla antes de k6
  ("dividir o fallar").
- Job `performance-soak-aggregate` evaluando `stage-aggregator-verdict.mjs
stage8-performance` sobre `needs: {performance-soak}`: registrado en el
  agregador `stage8-performance`.

## 2. Carga sostenida k6

`e2e/performance/soak-test.js`:

- `constant-arrival-rate`, carga promedio sostenida (`SOAK_RATE`, default 10
  req/s), duración `SOAK_DURATION_SECONDS` (default 7200 s, máx 21600 s).
- Requiere `STAGING_URL` y `SOAK_PATH` (o `AUTOSCALING_LOAD_PATH`);
  fail-closed si faltan.
- Thresholds base: p95 `< SOAK_P95_MS` (default 500), `http_req_failed
< SOAK_ERROR_RATE` (default 0.05), `dropped_iterations count==0`.
- `handleSummary` escribe `soak-summary.json` (kind `stage8-soak-summary`)
  con `scenario`, `registry` (digest, commit, runner, fecha, línea de
  versión) y `metrics`.

## 3. Gate de memoria (working set) y derivas

`scripts/ci/soak-observe.mjs` muestrea en segundo plano durante la corrida:

- Memoria working set: Prometheus (`secrets.PROM_URL` + `vars.PROM_MEM_QUERY`)
  si está configurado; si no, suma `kubectl top pods -n <ns>` de
  metrics-server (opcional `vars.SOAK_POD_PREFIX`).
- p95 (opcional): Prometheus (`PROM_URL` + `secrets.PROM_P95_QUERY`).
- Escribe `soak-observations.json` con
  `samples: [{at, workingSetMiB, p95Ms}]`.

`scripts/ci/soak-verdict.mjs` evalúa post-run y escribe `soak-verdict.json`:

- **Calentamiento**: ignora muestras antes de `warmupSeconds` (default 600 s).
- **Memoria**: compara la mediana de la primera ventana post-calentamiento con
  la de la última ventana (default 600 s). Deriva % mayor que
  `memoryDriftPct` (default 20%) → **FAIL**. Sin al menos 2 muestras
  post-calentamiento → FAIL (fail-closed).
- **p95**: deriva con muestras post-calentamiento si existen; si no, summary
  vs `baseline.json` (`--baseline`); si no, summary vs `--p95-ms`.
- **Error**: summary vs baseline (`errorDriftAbs`, default 0.01) o threshold
  `--error-rate`.
- **Duración > 6 h** o `dropped_iterations > 0` → FAIL.
- Exit 1 en FAIL; 0 en PASS.

## 4. Evidencia y Stage 9

- Artefacto `evidence-performance-soak-<run_id>` (`if: always()`, retención
  90 días): `soak-summary.json`, `soak-observations.json`,
  `soak-verdict.json`, `perf-run-record.json` y logs.
- `perf-run-record.json` (tipo `soak`) incluye: `digest`, `commit`,
  `versionLine` (`major.minor`, de `inputs.version_line`/`vars.VERSION_LINE` o
  `package.json`), `environment`, `runner`, `date`, `verdict`, SHA-256 de cada
  archivo y `baselineSha256` si se usó baseline.
- Stage 9 exige un soak reciente de la misma línea de versión: consume
  `date` y `versionLine` de este run record (change
  `cd-stage9-performance-verification`).

## 5. Variables

| Nombre                              | Uso                                           |
| ----------------------------------- | --------------------------------------------- |
| `SOAK_PATH`                         | endpoint objetivo (o `AUTOSCALING_LOAD_PATH`) |
| `SOAK_RATE`                         | tasa promedio req/s (default 10)              |
| `SOAK_DURATION_SECONDS`             | duración 60–21600 s (default 7200)            |
| `SOAK_P95_MS`                       | umbral p95 (default 500)                      |
| `SOAK_ERROR_RATE`                   | umbral error (default 0.05)                   |
| `SOAK_VUS` / `SOAK_MAX_VUS`         | dimensionado de VUs                           |
| `SOAK_POLL_SECONDS`                 | intervalo de muestreo (default 60)            |
| `SOAK_WARMUP_SECONDS`               | calentamiento (default 600)                   |
| `SOAK_MEMORY_DRIFT_PCT`             | deriva máx. working set (default 20)          |
| `SOAK_P95_DRIFT_PCT`                | deriva máx. p95 (default 20)                  |
| `SOAK_ERROR_DRIFT_ABS`              | deriva máx. error vs baseline (default 0.01)  |
| `SOAK_BASELINE_PATH`                | baseline.json opcional                        |
| `SOAK_POD_PREFIX`                   | filtro de pods para `kubectl top`             |
| `PROM_MEM_QUERY` / `PROM_P95_QUERY` | consultas Prometheus opcionales               |
| `STAGING_EKS_CLUSTER`               | clúster EKS de staging (obligatorio)          |

## 6. Pruebas

`scripts/ci/soak.test.mjs`: contrato del script k6 y del workflow (schedule +
dispatch, timeout <= 360, tope 6 h, k6 vía mise), observador, gate de memoria
tras calentamiento (ignora warmup, falla con deriva), derivas p95/error
(observaciones/baseline/threshold), fail-closed, run record con hashes y CLI.

## 7. Pendiente externo

La corrida real de 2 h contra staging (task 3.1) no se ejecuta en este
entorno; la verificación es unitaria y estática.
