# Stage 10 — Canary Analysis + Auto-Rollback

Change `cd-stage10-canary-analysis-rollback`. **Bloqueante**, excepto el umbral
minimo de requests (advisory hasta definir el valor). Implementa el item 7 de
la caja DEPLOY Stage 10 (§14.9 y diagrama §23.3).

## 1. Manifests de Argo Rollouts

Directorio `deploy/argo-rollouts/`:

- `analysis-template.yaml` (`AnalysisTemplate` `canary-analysis`, namespace
  `production`):
  - `provider.prometheus` (address + PromQL) por metrica.
  - Toda `successCondition` exige `len(result) > 0`: datos vacios NO aprueban.
  - Umbrales iguales al baseline versionado de Stage 8
    (`e2e/performance/baseline.json`): `errorRate` 0.05, `p95Ms` 500.
  - `failureLimit: 1` → el primer fallo aborta el Rollout y devuelve el peso
    del canary a 0 (Auto-rollback [FF]).
  - `inconclusiveLimit: 1` → un resultado inconcluso pausa el step hasta
    decision humana (resume/abort); no se auto-aprueba.
  - Metricas: `error-rate`, `latency-p95`, `request-volume`.
- `rollout.yaml` (`Rollout` `project-one-api`):
  - `strategy.canary.steps`: 5 → 25 → 50 → 100%, cada peso seguido de su
    propio `analysis` (AnalysisRun generado por el Rollout desde
    `canary-analysis`).
  - `abortScaleDownDelaySeconds: 30` para el auto-rollback.
  - La imagen se sustituye en el deploy por el digest aprobado en Stage 9
    (sin rebuild).
  - Sin router de trafico los pesos son best-effort por replicas; el router
    real (ALB o Gateway API) lo define `cd-stage10-traffic-router`.

## 2. Script gate

`scripts/ci/stage10-canary-analysis-rollback.mjs` (solo Node + `yaml`):

- Entradas: `--manifests <dir>` (default `deploy/argo-rollouts`),
  `--baseline <json>` (default `e2e/performance/baseline.json`),
  `--analysis-run <json/yaml>` (opcional; evalua `status.metricResults`),
  `--min-requests <n>` (o `STAGE10_CANARY_MIN_REQUESTS`),
  `--low-traffic-policy extend|health-only` (o
  `STAGE10_LOW_TRAFFIC_POLICY`, default `extend`), `--now`, `--out`
  (default `stage10-reports/canary-analysis-rollback.json`).
- Salida: reporte `kind: stage10-canary-analysis-rollback` con `verdict`
  (`PASS | FAIL | INCONCLUSIVE | LOW-TRAFFIC`), `action`
  (`continue | abort | pause | extend | health-only`), `canaryWeight`
  (0 en FAIL), `autoRollback`, `humanDecision`, `minRequests`, `manifests`,
  `analysis`, `warnings`, `errors`.
- Exit: 0 PASS, 1 FAIL, 2 error de uso, 3 PAUSA (inconcluso o poco trafico).

Checks (fail-closed):

1. **Datos vacios:** `len(result) > 0` en toda `successCondition` de los
   manifests y en las muestras de cada metrica del AnalysisRun; vacio → FAIL.
2. **Umbrales desde baseline:** baseline ausente/invalido → FAIL; el threshold
   del manifest debe ser igual al del baseline de Stage 8; una muestra igual o
   superior al umbral → FAIL.
3. **Minimo de requests:** sin definir → advisory (warnings, el scoring
   continua); definido → bloqueante; por debajo → `LOW-TRAFFIC` (extender
   duracion o canary solo de salud, error/latencia gruesa).
4. **Inconcluso:** phase `Inconclusive`/`Running`/`Pending` → `INCONCLUSIVE`,
   `action: pause`, `humanDecision: resume|abort` (sin auto-aprobacion).
5. **Fallo:** phase `Failed`/`Error`, umbral excedido o datos vacios → FAIL,
   `action: abort`, `canaryWeight: 0` (Auto-rollback [FF]).
6. **Traffic shifting:** steps 5 → 25 → 50 → 100 con analysis por paso y
   template existente.

## 3. Job en `deploy.yml`

- `cd-stage10-canary-analysis-rollback` en Stage 10 DEPLOY,
  `needs: [cd-stage10-traffic-router]`, `if: success()`,
  `permissions: { contents: read }`, `timeout-minutes: 10`.
- Ejecuta el script con `deploy/argo-rollouts`,
  `e2e/performance/baseline.json` y `vars.STAGE10_CANARY_MIN_REQUESTS`
  (opcional) / `vars.STAGE10_LOW_TRAFFIC_POLICY` (default `extend`).
- Sube `evidence-stage10-canary-analysis-rollback-<run_id>` (retencion 90 d).
- `cd-stage10-traffic-router`: placeholder de orden (notice) hasta que
  aterrice el change `cd-stage10-traffic-router`, que lo reemplaza. Existe
  para satisfacer `needs: [cd-stage10-traffic-router]` y actionlint.
- Agregador: membership declarada aqui; el registro en `stage10-deploy-*`
  (`needs`) solo lo escribe `cd-stage10-deploy-aggregator-topology`.

## 4. Pruebas

`scripts/ci/stage10-canary-analysis-rollback.test.mjs`: manifests validos,
`len(result) > 0` obligatorio, baseline ausente/invalido, threshold distinto
al baseline, steps 5/25/50/100 con analysis por paso, auto-rollback
configurado, template inexistente, `failureLimit`/`inconclusiveLimit`
requeridos; AnalysisRun con datos vacios (smoke → FAIL), umbral excedido
(peso 0), inconcluso (pausa), phase desconocida, minimo de requests advisory /
definido / poco trafico (`extend` y `health-only`), valores invalidos; gate y
CLI (PASS 0, FAIL 1, pausa 3) y wiring del job en `deploy.yml`.

## 5. Limites

- El AnalysisRun real (Prometheus + trafico de produccion) no se ejecuto en
  este entorno; la evaluacion se prueba con AnalysisRun simulados y los
  manifests se validan estaticamente (no hay cluster Argo Rollouts en CI).
- El valor del minimo de requests sigue sin definir (spike, task 1.5): el
  umbral queda advisory hasta que existan datos de trafico real y se defina.
- El wiring completo al deploy a produccion (agregadores `stage10-deploy-*`)
  depende de `cd-stage10-deploy-aggregator-topology`.
