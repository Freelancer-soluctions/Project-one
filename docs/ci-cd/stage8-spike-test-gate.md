# Stage 8 — Spike Testing k6 gate

Cubre el change `ci-stage8-spike-test-gate`. **Bloqueante** por release
candidate: sin veredicto PASS no se promueve.

## 1. Diseño del spike (~7 min)

`e2e/performance/spike-test.js` + `e2e/performance/spike-band.js`:

- Tres escenarios `constant-arrival-rate` con `startTime` secuencial
  (`phase: base|burst|recovery`):
  - `base`: 120 s a `SPIKE_BASE_RATE` (default 10 req/s) — línea base.
  - `burst`: 60 s a `SPIKE_BURST_RATE` (default 50 req/s) — ráfaga corta.
  - `recovery`: 240 s a `SPIKE_BASE_RATE` — ventana de recuperación.
  - Total por defecto 420 s (7 min). `resolveSpikePlan` falla si una fase es
    `<= 0`, si el total supera 900 s (15 min), si la ráfaga no supera la base
    o si `SPIKE_MAX_VUS < SPIKE_VUS`.
- Cada request lleva el tag `phase` (`exec.scenario.name`). Los submetrics
  `http_req_duration{phase:...}` y `http_req_failed{phase:...}` se declaran en
  `thresholds` para que k6 los emita en el summary.
- Thresholds k6 (diagnóstico, `abortOnFail: false`): `p(95) < SPIKE_P95_MS`
  (default 500), `http_req_failed < SPIKE_ERROR_RATE` (default 0.05) y
  `dropped_iterations count==0` (si no se sostuvo la tasa, corrida INVÁLIDA).
- `handleSummary` escribe `spike-summary.json` (kind `stage8-spike-summary`)
  con `scenario`, `bandPct`, `registry` (digest, commit, runner, fecha, línea
  de versión) y `phases` (`base`/`burst`/`recovery`: `p95Ms`, `errorRate`,
  `requests`).

## 2. Criterio de recuperación (banda base ±10%)

Los thresholds de k6 son expresiones estáticas y no comparan fases (design
`ci-stage8-performance-verdict` D2). Por eso la comparación se calcula
post-run en `scripts/ci/spike-verdict.mjs`:

- Referencia: fase `base`. Objetivo: fase `recovery` (la ráfaga `burst` no se
  gatea, solo se informa).
- Banda: `base ±SPIKE_BAND_PCT%` (default 10, calibrable con `--band-pct` o
  `summary.bandPct`), aplicada a p95 y a error rate, en ambos lados de la
  banda. Base 0 → banda `[0, 0]`.
- Pasan si `recovery` cae dentro de la banda en p95 y en error rate. Si algún
  valor queda fuera → **FAIL**.
- Fail-closed: summary ausente/inválido o kind incorrecto, fase sin métricas
  p95/error, duración inválida o `> 900 s`, o `dropped_iterations > 0` →
  **FAIL**.
- Emite `spike-verdict.json` (kind `stage8-spike-verdict`, `status`
  `PASS|FAIL`, `errors`, `p95`, `error`, `phases`, `bandPct`,
  `durationSeconds`). Exit 1 en FAIL; 0 en PASS.

## 3. Job y agregador

`.github/workflows/deploy.yml` → job `performance-spike-test`:

- `needs: [stage7-complete, deploy-staging]`,
  `if: needs.stage7-complete.result == 'success'`, `timeout-minutes: 20`,
  `concurrency: deploy-staging` (`cancel-in-progress: false`).
- k6 vía `mise install --locked "aqua:grafana/k6@2.4.0"` + `mise exec -- k6 run`
  (nunca `grafana/k6-action`).
- `node --check` de `spike-band.js`, `spike-test.js` y `spike-verdict.mjs`.
- Si falta `STAGING_URL` o `SPIKE_PATH`/`AUTOSCALING_LOAD_PATH` → falla
  fail-closed. Si falta `spike-summary.json` tras la corrida → falla.
- Evidencia `evidence-performance-spike-test-<run_id>` (`if: always()`,
  retención 30 días): `spike-summary.json`, `spike-verdict.json`,
  `spike-k6.log`.
- Registrado en `stage8-performance-complete.needs`: el agregador
  `stage8-performance` no autoriza su skip (bloqueante).

## 4. Variables

| Nombre                        | Uso                                            |
| ----------------------------- | ---------------------------------------------- |
| `SPIKE_PATH`                  | endpoint objetivo (o `AUTOSCALING_LOAD_PATH`)  |
| `SPIKE_BASE_RATE`             | tasa de base/recuperación req/s (default 10)   |
| `SPIKE_BURST_RATE`            | tasa de la ráfaga req/s (default 50)           |
| `SPIKE_BASE_SECONDS`          | duración de la base (default 120)              |
| `SPIKE_BURST_SECONDS`         | duración de la ráfaga (default 60)             |
| `SPIKE_RECOVERY_SECONDS`      | duración de recuperación (default 240)         |
| `SPIKE_BAND_PCT`              | banda ±% sobre la base (default 10)            |
| `SPIKE_P95_MS`                | cota absoluta p95 de diagnóstico (default 500) |
| `SPIKE_ERROR_RATE`            | cota absoluta de error de diagnóstico (0.05)   |
| `SPIKE_VUS` / `SPIKE_MAX_VUS` | dimensionado de VUs (20 / 150)                 |

## 5. Pruebas

`scripts/ci/spike.test.mjs`: plan (~7 min, validaciones), extracción de fases
desde submetrics, contrato del script k6 y del job, agregador (skip no
autorizado), gate de recuperación (PASS dentro de banda, FAIL p95/error fuera
de banda, ambos lados, ráfaga no gateada, banda configurable, base 0,
fail-closed, `dropped_iterations`), helpers de banda y CLI.

## 6. Pendiente externo

La corrida real del spike contra staging (task 3.1) no se ejecuta en este
entorno; la verificación es unitaria y estática.
