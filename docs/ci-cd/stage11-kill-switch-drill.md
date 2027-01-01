# Stage 11 — Kill-Switch Drill

Change `cd-stage11-kill-switch-drill`. **ADVISORY**: evidencia operativa, no es
gate de merge ni bloquea Stage 11. Corre en sus propios workflows, fuera del
agregador. Depende de `cd-stage11-feature-flag-kill-switch` (toggle auditado sin
redeploy).

## 1. Cadencia (task 1.1, 1.4; ADR-001)

Config: `config/kill-switch-drill.json`.

- **Staging — mensual programado**: `.github/workflows/kill-switch-drill.yml`,
  `schedule` con `cron: '0 3 1 * *'` (día 1 de cada mes, 03:00 UTC) +
  `workflow_dispatch` manual. Gateado por
  `vars.KILL_SWITCH_DRILL_ENABLED == 'true'`.
- **Producción — game day trimestral**: `.github/workflows/kill-switch-game-day.yml`.
  **Solo `workflow_dispatch`** (sin `schedule` ni `cron`): el run trimestral se
  dispara a mano y pasa por el GitHub Environment `production` con revisores
  (`environment: production`). Gateado por
  `vars.KILL_SWITCH_GAME_DAY_ENABLED == 'true'`.
  - Solo feature de bajo riesgo: el input `low_risk_confirmed` debe ser `true`.
  - Stop condition obligatoria (`stop_condition`, mínimo 10 caracteres); si
    `/health` no responde 200 durante la ventana, se aborta y se restaura el
    flag ON. El registro guarda `stopCondition` y `stopConditionRespected`.
  - Aprobación: `approval: { environment: 'production', reviewersRequired: true }` (campo de evidencia; el control real es el Environment gate de GitHub).

## 2. Pasos del drill (task 1.2)

Orden exacto en `config/kill-switch-drill.json` (`drill.steps`):
`flip → time → verify-off → verify-no-side-effects → log → flip-back → time`.

1. **flip**: `PATCH` a LaunchDarkly (`environments/{staging|production}/on` =
   `false`). Un `trap restore_flag EXIT` restaura el flag ON si el drill falla a
   mitad.
2. **time**: espera 30 s para que el servidor sondee el proveedor
   (`FEATURE_FLAG_POLL_INTERVAL_MS` default 30 s) y registra el timestamp.
3. **verify-off**: consulta el flag en el proveedor hasta confirmar `on=false`
   (`offVerifiedAt`).
4. **verify-no-side-effects**: llama `${STAGING_URL}/health` o
   `${PROD_URL}/health` tres veces; si no responde 200, falla el drill (en game
   day se respeta la stop condition y se restaura).
5. **log**: registra la auditoría del toggle con
   `scripts/ci/feature-flag-kill-switch.mjs audit` (`--reason "kill-switch drill <id>"`
   o `"kill-switch game day <id>: <motivo>"`, `--out stage11-reports/...`).
6. **flip-back**: `PATCH` `on=true` y confirma el estado en el proveedor
   (`flippedBackAt`).
7. **time**: marca `completedAt` y evalúa los tiempos.

Límites (`drill`): `maxTimeToOffSeconds: 90` (inicio → OFF verificado) y
`maxRestoreSeconds: 90` (flip-back → fin). El proveedor es LaunchDarkly
(`provider.selected`); el fallback Unleash OSS requiere toggle manual y el
workflow falla cerrado (`PROVIDER != launchdarkly`).

## 3. Evaluación y atestación (task 1.3; ADR-002)

`scripts/ci/kill-switch-drill.mjs`:

- `evaluate --drill <json> [--config ...] [--now ISO] [--out]`:
  - entrada: `drillId`, `mode` (`staging-drill|game-day`), `environment`
    (`staging|production`), `flag` (`FEATURE_<NAME>`), `provider`, timestamps
    `startedAt`, `flippedOffAt`, `offVerifiedAt`, `sideEffectsVerifiedAt`,
    `loggedAt`, `flippedBackAt`, `completedAt`, `sideEffects` (`checked`,
    `healthy`), `logEntry` (`audit`, `reason`); para game day también
    `lowRiskConfirmed`, `stopCondition`, `stopConditionRespected`, `approval`.
  - valida campos, entorno por modo, orden de fechas, fechas no futuras,
    efectos secundarios sanos, log de auditoría, tiempos dentro de los límites y
    condiciones de game day.
  - salida: `kind: stage11-kill-switch-drill-attestation`, `verdict` (`PASS|FAIL`),
    `advisory: ADVISORY`, `checks`, `errors`, `measured`
    (`timeToOffSeconds`, `offDurationSeconds`, `restoreSeconds`), `thresholds`.
  - Exit 0 `PASS`, 1 `FAIL`, 2 uso/lectura/escritura.
- `verify [--config ...] [--now ISO] [--out]`: valida la configuración y el
  cableado estático (workflow mensual staging con schedule, game day
  dispatch-only con environment approval y stop condition, artifact, docs y
  marca `(exists)` en §23.3, ausencia en `deploy.yml`).
- Exporta: `validateConfig`, `evaluateDrill`, `verifyDrillSetup`; constantes
  `REPORT_KIND`, `ATTESTATION_KIND`, `DEFAULT_CONFIG_PATH`, `DEFAULT_OUT_PATH`,
  `MODES`, `PROVIDERS`, `REQUIRED_STEPS`.

La **atestación** se guarda como artifact del workflow (`if: always()`, 90
días):

- staging: `evidence-kill-switch-drill-<run_id>` (incluye
  `kill-switch-drill-attestation.json` y la auditoría del toggle).
- game day: `evidence-kill-switch-game-day-<run_id>`.

## 4. Riesgos y controles

- **Disrupción en producción**: game day solo con feature de bajo riesgo
  (`low_risk_confirmed=true`), stop condition obligatoria, aprobación del
  Environment `production` con revisores y restauración del flag en `trap` y en
  el paso `flip-back`.
- **Sin automatización del kill-switch**: el toggle sigue siendo humano
  (`workflow_dispatch` + `feature-flag-kill-switch.yml`); el drill solo ejecuta
  el ciclo controlado y falla cerrado si faltan credenciales/variables.
- **Limitación**: `verify-off` comprueba el estado del flag en el proveedor y
  `/health` de la app; no valida la respuesta funcional de cada ruta apagada.

## 5. Activación y staging (task 2.3)

1. Configurar `KILL_SWITCH_DRILL_ENABLED=true`,
   `KILL_SWITCH_DRILL_FLAG`, `KILL_SWITCH_DRILL_STAGING_URL`,
   `LAUNCHDARKLY_PROJECT_KEY`, `secrets.LAUNCHDARKLY_API_TOKEN` y, para game
   day, `KILL_SWITCH_GAME_DAY_ENABLED=true` y `KILL_SWITCH_GAME_DAY_URL`.
   **Pendiente en este entorno.**
2. Validación local: `verify` sobre el repo y `evaluate` con fixtures de drill y
   game day. **No** se ejecutó el drill contra LaunchDarkly ni staging/producción
   reales en este entorno.

## 6. Pruebas

`scripts/ci/kill-switch-drill.test.mjs`: configuración (cadencia, pasos,
límites, game day, artifact, proveedor, non-goals y rechazos); evaluación de
drill staging PASS con tiempos medidos (OFF 40 s, apagado 20 s, restore 5 s);
límites de tiempo excedidos; efectos secundarios/log ausentes; campos, entorno,
fechas, orden y futuro; game day PASS y fallos por low-risk, stop condition,
stop condition no respetada, aprobación y entorno; `verify` sobre el repo real y
fallos por archivos faltantes/config inválida; CLI `evaluate`/`verify`
(PASS/FAIL/exit 2); wiring de ambos workflows (cron mensual, dispatch-only del
game day, gate, environment, stop condition, trap, artifact 90 d); ausencia en
`deploy.yml`; doc y marca `(exists)` en §23.3.
