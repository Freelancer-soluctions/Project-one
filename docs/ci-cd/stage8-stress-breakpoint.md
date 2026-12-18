# Stage 8 — Stress / Breakpoint Testing k6

Cubre el change `ci-stage8-stress-breakpoint`. **Advisory por diseño**: no
bloquea deploys ni releases. La capacidad/breakpoint discovery no tiene
pass/fail estable; bloquear produciría falsos rojos. No se registra en el
agregador bloqueante `stage8-performance` porque no corre por merge/RC.

## 1. Workflow (programado / manual)

`.github/workflows/stage8-stress.yml` (workflow aparte para no añadir
`schedule:` a `deploy.yml`):

- `schedule: cron '0 4 * * 0'` (semanal, domingo 04:00 UTC; después del soak).
- `workflow_dispatch` con `mode` (`stress` por defecto, o `breakpoint`),
  `duration_seconds`, `rate`, `breakpoint_max_rate` y `version_line`.
- Job `performance-stress`: corre en `schedule` o en dispatch con
  `mode != breakpoint`. `timeout-minutes: 90`, `concurrency: deploy-staging`
  (`cancel-in-progress: false`).
- Job `performance-breakpoint`: **solo** `workflow_dispatch` con
  `mode == breakpoint`; sin gate.

## 2. Stress k6 (supervivencia informativa)

`e2e/performance/stress-test.js` + `e2e/performance/stress-plan.js`:

- Carga > promedio: `STRESS_AVERAGE_RATE` (default 20) y `STRESS_RATE`
  (default 40). `resolveStressPlan` falla si `STRESS_RATE <=
STRESS_AVERAGE_RATE`.
- Duración 5–60 min: `STRESS_DURATION_SECONDS` debe estar entre 300 y 3600 s
  (default 600). El workflow también valida el rango antes de k6.
- Fases `constant-arrival-rate` etiquetadas `phase` (`exec.scenario.name`):
  - `base` (`STRESS_BASE_SECONDS`, default 60 s) a `STRESS_AVERAGE_RATE`.
  - `stress` (`STRESS_DURATION_SECONDS`, 5–60 min) a `STRESS_RATE`.
  - `recovery` (`STRESS_RECOVERY_SECONDS`, default 60 s) a
    `STRESS_AVERAGE_RATE`.
- Thresholds k6 solo de diagnóstico (`abortOnFail: false`): p95, error rate y
  `dropped_iterations count==0`. Los submetrics `http_req_duration{phase:...}`
  y `http_req_failed{phase:...}` se declaran para emitirlos.
- `handleSummary` escribe `stress-summary.json` (kind `stage8-stress-summary`,
  `advisory: true`, `gate: 'none'`) con `scenario`, `registry`, `phases` y
  `metrics`.

## 3. Evidencia de supervivencia (sin gate)

`scripts/ci/stress-verdict.mjs` evalúa post-run y **nunca bloquea** (exit 0
salvo error de uso = 2):

- `survived`: la fase `stress` tuvo requests, error rate <=
  `--survival-error-rate` (default 0.10), sin `dropped_iterations`, duración
  válida 300–3600 s y `STRESS_RATE > STRESS_AVERAGE_RATE`.
- `recovered`: p95 y error rate de `recovery` caen en la banda de `base` ±
  `--recovery-band-pct`% (default 25), ambos lados.
- Estado informativo: `SURVIVED` | `NOT_RECOVERED` | `DEGRADED` |
  `INVALID_RUN` | `NO_DATA`. Todos llevan `advisory: true`, `gate: 'none'`,
  `blocking: false`.
- Emite `stress-verdict.json` (kind `stage8-stress-verdict`) y, con
  `--run-record`, `perf-run-record.json` (tipo `stress`, hashes SHA-256,
  `date` y `versionLine`) para Stage 9.

## 4. Breakpoint k6 (capacidad, solo manual, sin gate)

`e2e/performance/breakpoint-test.js` + `e2e/performance/breakpoint-plan.js`:

- Executor `ramping-arrival-rate` con rampa escalonada de
  `BREAKPOINT_START_RATE` (default 10) a `BREAKPOINT_MAX_RATE` (default 200)
  en `BREAKPOINT_STEPS` (default 10) pasos de `BREAKPOINT_STEP_SECONDS`
  (default 60). Tope de duración total 3600 s (60 min). `maxRate > startRate`.
- Cada request lleva el tag `step` según `exec.state.testRunDurationMs`; los
  submetrics `http_req_duration{step:N}` y `http_req_failed{step:N}` se
  declaran para emitirlos. Sin thresholds de gate (solo `count>=0` / `p(95)>=0`
  informativos).
- `handleSummary` escribe `breakpoint-summary.json` (kind
  `stage8-breakpoint-summary`, `advisory: true`, `gate: 'none'`) con `steps`
  (`index`, `targetRate`, `p95Ms`, `errorRate`, `requests`).

`scripts/ci/breakpoint-verdict.mjs` (advisory, exit 0 salvo uso = 2):

- Escalón sostenible: tiene tráfico, p95 <= `--p95-ms` (default 500) y error
  rate < `--error-rate` (default 0.05).
- `capacityEstimate`: último escalón sostenible antes del primer fallo.
- `breakpoint`: primer escalón no sostenible con sus motivos, o `null` si no
  se observó fallo.
- Nota `dropped_iterations > 0` (posible techo del generador o del sistema).
- Emite `breakpoint-verdict.json` (kind `stage8-breakpoint-verdict`) y, con
  `--run-record`, `perf-run-record.json` (tipo `breakpoint`).

## 5. Evidencia y Stage 9

- `evidence-performance-stress-<run_id>` y
  `evidence-performance-breakpoint-<run_id>` (`if: always()`, retención 90
  días): summary, verdict, `perf-run-record.json` y log de k6.
- El run record sigue el contrato de `ci-stage8-performance-verdict`
  (`perf-run-record.json`: tipo, digest, commit, línea de versión, entorno,
  runner, fecha, veredicto, SHA-256 por archivo) con `advisory: true` y
  `gate: 'none'`.

## 6. Variables

| Nombre                                         | Uso                                           |
| ---------------------------------------------- | --------------------------------------------- |
| `STRESS_PATH` / `BREAKPOINT_PATH`              | endpoint objetivo (o `AUTOSCALING_LOAD_PATH`) |
| `STRESS_AVERAGE_RATE`                          | carga promedio de base/recovery (default 20)  |
| `STRESS_RATE`                                  | carga de stress > promedio (default 40)       |
| `STRESS_DURATION_SECONDS`                      | duración del stress 300–3600 s (default 600)  |
| `STRESS_BASE_SECONDS`                          | duración de la base (default 60)              |
| `STRESS_RECOVERY_SECONDS`                      | duración de recuperación (default 60)         |
| `STRESS_P95_MS` / `STRESS_ERROR_RATE`          | cotas absolutas de diagnóstico                |
| `STRESS_VUS` / `STRESS_MAX_VUS`                | dimensionado de VUs (40 / 200)                |
| `STRESS_SURVIVAL_ERROR_RATE`                   | error máx. para sobrevivir (default 0.10)     |
| `STRESS_RECOVERY_BAND_PCT`                     | banda ±% recovery vs base (default 25)        |
| `BREAKPOINT_START_RATE`                        | tasa inicial de la rampa (default 10)         |
| `BREAKPOINT_MAX_RATE`                          | tasa máxima de la rampa (default 200)         |
| `BREAKPOINT_STEPS` / `BREAKPOINT_STEP_SECONDS` | escalones y segundos por escalón (10 / 60)    |
| `BREAKPOINT_P95_MS` / `BREAKPOINT_ERROR_RATE`  | umbrales de escalón sostenible                |
| `BREAKPOINT_VUS` / `BREAKPOINT_MAX_VUS`        | dimensionado de VUs (30 / 400)                |

## 7. Pruebas

`scripts/ci/stress.test.mjs`: planes de stress y breakpoint (validaciones),
extracción de fases/pasos desde submetrics, contrato de scripts k6 y del
workflow (schedule + dispatch, breakpoint solo dispatch, k6 vía mise pineada,
artefactos), evidencia de supervivencia (SURVIVED/NOT_RECOVERED/DEGRADED/
INVALID_RUN/NO_DATA, banda y umbral calibrables, run record tipo `stress`,
CLI siempre exit 0) y evidencia de breakpoint (estimación de capacidad,
breakpoint, escalones sin tráfico, `dropped_iterations`, run record tipo
`breakpoint`, CLI siempre exit 0).

## 8. Pendiente externo

La corrida real de stress contra staging (task 2.1) no se ejecuta en este
entorno; la verificación es unitaria y estática.
