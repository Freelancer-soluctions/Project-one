# Stage 11 — SLO Monitoring + Error Budget Policy

Change `cd-stage11-slo-error-budget`. **BLOCKING** desde día 1: sin SLO y
alertas de burn-rate no hay safety net cuantitativo para releases. Config SSOT:
`config/slo-error-budget.json`. Owner: `platform-team`.

## 1. SLI / SLO / ventana / owner (task 1.1)

| Campo      | Valor                                                                 |
| ---------- | --------------------------------------------------------------------- |
| SLI        | Availability (ratio HTTP no-5xx / total) y latencia p95 (ms)          |
| Fuente     | Prometheus (`http_requests_total`, `http_request_duration_ms_bucket`) |
| SLO target | **99.9%** (error budget 0.1%)                                         |
| Ventana    | **28 días** (4 semanas), dentro de 28-30d                             |
| Owner      | `platform-team`                                                       |
| Baseline   | `e2e/performance/baseline.json` (`p95Ms: 500`)                        |

Las queries SLI solo cuentan tráfico de usuario:
`traffic_marker="user"`. La latencia usa el umbral del baseline Stage 8
(`thresholdMs: 500`).

## 2. Alertas multi-window / multi-burn-rate (task 1.2)

Reglas Prometheus en `deploy/observability/alert-rules.yml`, grupo
`stage11-slo` (SRE Workbook, 99.9%):

| Regla                       | Burn rate | Ventanas   | Budget  | Umbral ratio | Acción     |
| --------------------------- | --------- | ---------- | ------- | ------------ | ---------- |
| `SloErrorBudgetBurnRate14x` | **14.4×** | **1h/5m**  | **2%**  | `0.0144`     | **page**   |
| `SloErrorBudgetBurnRate6x`  | **6×**    | **6h/30m** | **5%**  | `0.006`      | **page**   |
| `SloErrorBudgetBurnRate1x`  | **1×**    | **3d/6h**  | **10%** | `0.001`      | **ticket** |

Cada regla exige que la ventana larga **y** la corta superen el umbral. Las
alertas `page` notifican on-call (severidad critical/page); la de `ticket` abre
un ticket (severidad warning). Runbook: `docs/runbooks/incidents/burn-rate.md`.

## 3. Error budget policy + gate Stage 9 (task 1.3)

`scripts/ci/slo-error-budget.mjs budget-state` genera el artifact
`stage11-error-budget-state` (por defecto `stage11-reports/error-budget-state.json`):

- **Freeze:** si el budget consumido supera el **100%** en la ventana de 4
  semanas, se congelan los cambios salvo **P0** y fixes de **security**
  (labels `p0`, `security`, `security-fix`, `--priority p0` o
  `--change-type security`) hasta volver dentro del SLO.
- **Postmortem:** si un solo incidente consume más del **20%** del budget, el
  postmortem es obligatorio antes de más cambios (`requiredPostmortemPending`).

El gate **Code Freeze Check de Stage 9** (`scripts/ci/stage9-governance-gate.mjs`,
fase A, sección `codeFreeze`) consume el `error-budget-state` vía
`--error-budget-state` con la variable `STAGE9_ERROR_BUDGET_STATE_PATH`
(default `stage9-evidence/error-budget-state.json`, estado fresco <= 24h). Un
budget agotado bloquea cambios no P0/security; un postmortem pendiente bloquea
fail-closed. Sin artifact no hay freeze por budget (comportamiento previo).

## 4. Exclusión de tráfico marcado (task 1.4)

ADR-002: header/User-Agent con marcador propio, alineado con Stage 10.

- **smoke:** header `X-Smoke-Prod: true`, User-Agent
  `project-one-smoke-prod/1.0`.
- **load:** header `X-Load-Test: true`, User-Agent `project-one-load/1.0`.
- **pentest:** header `X-Pentest: true`, User-Agent `project-one-pentest/1.0`.

El middleware (`apps/server/src/config/telemetry.ts`,
`classifyTrafficMarker`) expone la label `traffic_marker`
(`user|smoke|load|pentest`) en `http_requests_total` y
`http_request_duration_ms`. Las queries SLI y las reglas de burn-rate filtran
`traffic_marker="user"`, por lo que smoke/load/pentest quedan excluidos del
SLI y del error budget.

## 5. Low-traffic guidance (task 1.5)

Cuando el tráfico es bajo, complementar burn-rate con **conteos absolutos** de
errores y **ventanas más largas** por servicio
(`lowTrafficGuidance.perService`):

| Servicio | Umbral absoluto (1h) | Ventanas más largas |
| -------- | -------------------- | ------------------- |
| `api`    | > 5 errores 5xx      | `6h`, `3d`          |
| `web`    | > 3 errores          | `6h`, `3d`          |

`web` aplica solo si `FRONTEND_ENABLED=true`. Con menos de 1000 requests/h, la
señal principal es el conteo absoluto.

## 6. Workflow y evidencia

Job `cd-stage11-slo-error-budget` en `.github/workflows/deploy.yml` (miembro de
`stage11-monitoring` / `stage11-complete`, según
`ci-stage11-aggregator-topology`): ejecuta `verify`, evalúa las alertas con la
carga sintética (`config/slo-error-budget.synthetic-load-sample.json`) y genera
el budget-state (`config/slo-error-budget.sample-budget-input.json`). Sube
`evidence-stage11-slo-error-budget-<run_id>` (90 días).

## 7. Validación de alertas con carga sintética (task 2.3)

`config/slo-error-budget.synthetic-load-sample.json` simula 2% de errores de
usuario en todas las ventanas (y 1000 requests marcados con 100% de error que
se excluyen). Ejecución local:

```bash
node scripts/ci/slo-error-budget.mjs verify \
  --config config/slo-error-budget.json \
  --out stage11-reports/slo-error-budget.json
node scripts/ci/slo-error-budget.mjs alerts \
  --config config/slo-error-budget.json \
  --input config/slo-error-budget.synthetic-load-sample.json \
  --out stage11-reports/slo-error-budget-alerts.json
node scripts/ci/slo-error-budget.mjs budget-state \
  --config config/slo-error-budget.json \
  --input config/slo-error-budget.sample-budget-input.json \
  --out stage11-reports/error-budget-state.json
```

Resultado local: las 3 alertas (`14.4×`, `6×`, `1×`) disparan con la carga
sintética. **No se ejecutaron** las alertas en un Prometheus/Alertmanager real
de staging ni con carga sintética real contra staging: validación **pendiente /
unverified** hasta desplegar las reglas y generar tráfico.

## 8. Pruebas

`scripts/ci/slo-error-budget.test.mjs`: config (SLO 99.9%, ventana 28d, owner,
burn-rates, exclusion, política, low-traffic, wiring Stage 9); evaluación de
alertas (14.4×/6×/1× disparan, exclusión de tráfico marcado sin falsos
positivos, ventanas inválidas); budget-state (sano, agotado >100%, incidente

> 20% con/sin postmortem, límites, input inválido) y consumo por
> `evaluateErrorBudgetGate` de Stage 9 (freeze, excepciones P0/security,
> estado vencido/kind inválido); `verify` sobre el repo y fallos por reglas o
> wiring; workflow y pipeline mark.

## 9. Límites

- No se validó en Prometheus/Alertmanager real ni en staging (sin cluster ni
  carga sintética real en este entorno).
- Umbrales y guía low-traffic deben re-baselinarse trimestralmente con datos
  de producción (depende de `baseline.json` de Stage 8).
- El budget-state en workflow usa el fixture de ejemplo; en producción se
  alimenta con datos reales de SLO/monitorización.
