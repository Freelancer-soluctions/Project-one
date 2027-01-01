# Stage 8 — Performance Preconditions

Cubre el change `ci-stage8-performance-preconditions`: fundación del Stage 8.
Registra las precondiciones de cada corrida **sin gate** y es dueño de los modos
`stage8-performance` y `stage8-complete` del agregador.

## 1. Orden y concurrencia

- Stage 8 corre **solo** tras `stage7-complete` en `success`
  (`if: needs.stage7-complete.result == 'success'` en todos los jobs Stage 8).
  Si Stage 7 no está verde, los jobs Stage 8 se saltan.
- Todos los jobs Stage 8 usan el concurrency group `deploy-staging` con
  `cancel-in-progress: false`: nunca corren en paralelo con Stage 7 ni entre sí.
- `stage8-preconditions` corre tras `stage7-complete` y `deploy-staging` (para
  tomar el digest desplegado).

## 2. Paridad staging↔producción documentada

- Manifiesto versionado: `docs/ci-cd/stage8-parity.json` con campos `replicas`,
  `requestsLimits`, `hpa`, `rateLimit`, `dataVolume` para `staging` y
  `production`. Se actualiza por PR cuando cambia la infraestructura.
- `scripts/ci/stage8-preconditions.mjs` (`evaluateParity`) compara los campos:
  - iguales y documentados → `capacityClaim: "capacity"`.
  - difiere o falta algún campo → `capacityClaim: "comparative-only"` y
    `differences`: el artefacto registra comparativo (regresión), **sin**
    afirmación de capacidad.

## 3. Registro por corrida (tags k6)

- `stage8-preconditions` toma digest (`deploy-staging.outputs.digest`), commit,
  runner y fecha y los guarda como `registry.tags` en
  `e2e/performance-reports/stage8-preconditions.json`.
- Los scripts k6 (`e2e/performance/load-test.js`, `perf-smoke.js`,
  `autoscaling-load.js`) reciben `RUN_DIGEST`, `RUN_COMMIT`, `RUN_RUNNER`,
  `RUN_DATE` y los emiten como `options.tags`; `load-test.js` también los
  incluye en `summary.json` (`registry`).

## 4. CPU del generador k6 ≤ 80%

- Límite `K6_CPU_LIMIT_PCT = 80`. El job del load gate muestrea `%CPU` del
  proceso k6 cada 5 s (`k6-cpu-pct.txt`) y pasa `--k6-cpu-pct` al veredicto.
- `load-gate-verdict.mjs`: CPU > 80% → `status: INVALID` (la corrida no gatea
  ni suma al ratchet).

## 5. AWS: tráfico legítimo y moderado

- Sin `vars.AWS_PENTEST_APPROVAL_REF` **ni** confirmación EKS escrita
  (`vars.AWS_EKS_CONFIRMATION_REF`) o Simulated Events >= 2 semanas
  (`vars.AWS_SIMULATED_EVENTS_WEEKS`), el volumen queda en nivel **smoke**
  (`LOAD_RATE=2`, `LOAD_DURATION_SECONDS=300`).
- `evaluateAwsVolume` registra `volumeMode: "smoke-level" | "full"` en el
  reporte de precondiciones.
- Terceros en stub: `vars.STAGE8_THIRD_PARTIES_STUBBED=true`.
- Datos sembrados/limpiados: `vars.STAGE8_DATA_SEEDED=true` y
  `vars.STAGE8_DATA_CLEANED=true`.

## 6. Agregador (dueño de los modos)

`scripts/ci/stage-aggregator-verdict.mjs` ya contiene:

- `stage8-performance`: estricto salvo skips condicionales declarados:
  `performance-autoscaling-validation` cuando `PROD_HPA_ENABLED != 'true'`,
  `performance-lighthouse-budget` cuando `FRONTEND_ENABLED != 'true'` y
  `performance-rate-limit-load` cuando `RATE_LIMIT_LOAD_ACTIVE != 'true'`.
  Cualquier otro skip o failure tiñe el agregador.
- `stage8-complete`: ningún skip autorizado; falla si
  `stage8-performance-complete` no es `success`.
- Jobs en `deploy.yml`: `stage8-performance-complete` (needs: lighthouse,
  perf-smoke, load-test-gate, autoscaling, spike-test, rate-limit-load) y
  `stage8-complete`.

## 7. Variables

| Nombre                                                             | Uso                                     |
| ------------------------------------------------------------------ | --------------------------------------- |
| `AWS_PENTEST_APPROVAL_REF`                                         | aprobación AWS para volumen completo    |
| `AWS_EKS_CONFIRMATION_REF` / `AWS_SIMULATED_EVENTS_WEEKS`          | confirmación EKS o ≥2 semanas simuladas |
| `STAGE8_THIRD_PARTIES_STUBBED`                                     | terceros en stub (`true`)               |
| `STAGE8_DATA_SEEDED` / `STAGE8_DATA_CLEANED`                       | datos sembrados/limpiados (`true`)      |
| `PROD_HPA_ENABLED` / `FRONTEND_ENABLED` / `RATE_LIMIT_LOAD_ACTIVE` | condiciones de jobs condicionales       |

## 8. Pruebas

`scripts/ci/stage8-preconditions.test.mjs`: orden y concurrencia, paridad
(capacity vs comparative-only), registro/tags k6, CPU ≤ 80% e INVALID,
política de volumen AWS, flags de terceros/datos, CLI, modos y skips
condicionales del agregador.
