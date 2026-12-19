# Stage 8 — Auto-scaling Validation (condicional HPA)

Cubre el change `ci-stage8-autoscaling-validation`. Caja Stage 8: solo aplica
si producción tiene HPA. Veredicto **bloqueante cuando aplica**, con **skip
condicional autorizado** en el agregador cuando producción no tiene HPA (N/A).

## 1. Condición de ejecución

- Job `performance-autoscaling-validation` en `.github/workflows/deploy.yml`:
  - `needs: [stage7-complete]`, `runs-on: ubuntu-24.04`, sin matriz, timeout 45.
  - `if: ${{ always() && vars.PROD_HPA_ENABLED == 'true' }}`.
  - Sin `PROD_HPA_ENABLED=true` el job se salta y `stage8-performance-complete`
    (`scripts/ci/stage-aggregator-verdict.mjs` modo `stage8-performance`)
    autoriza ese skip como N/A declarado.
  - Con `PROD_HPA_ENABLED=true`, un skip del job no está autorizado y tiñe el
    agregador (fail-closed).

## 2. Qué verifica

1. **Paridad HPA staging ↔ producción** (`scripts/ci/autoscaling-validation.mjs`):
   spec normalizado idéntico (`scaleTargetRef`, `minReplicas`, `maxReplicas`,
   `metrics`, `behavior`) y `behavior` **explícito** (`scaleUp` y `scaleDown`
   presentes con políticas/ventana). Un HPA sin `behavior` o distinto → FAIL.
2. **Decisión de escalar → réplicas Ready → p95 recuperado**:
   - `scripts/ci/autoscaling-observe.mjs` muestrea en paralelo a la carga k6
     (`e2e/performance/autoscaling-load.js`, `ramping-arrival-rate` subida →
     sostenimiento → bajada): réplicas deseadas del HPA (`kubectl get hpa`),
     réplicas Ready del Deployment objetivo y p95 desde Prometheus
     (`secrets.PROM_URL` + `secrets.PROM_P95_QUERY`).
   - El validador exige: primera muestra con `desiredReplicas > baseline` tras
     `loadStartAt`; luego `readyReplicas >= desiredReplicas`; luego
     `p95Ms <= target` (`vars.AUTOSCALING_TARGET_P95_MS` o p95 baseline). Todas
     dentro de `vars.AUTOSCALING_WINDOW_SECONDS` (default 300 s).
3. **Scale-in**: primera muestra tras `loadDropAt` con `desiredReplicas` de
   vuelta al baseline. Si falta → FAIL.
4. **Nivel nodo**: si producción escala nodos (`PROD_NODE_AUTOSCALING_ENABLED`)
   y staging no (`STAGING_NODE_AUTOSCALING_ENABLED`), el reporte registra
   `nodeLevelNote: "nivel nodo NO validado"` en
   `autoscaling-validation.json` y en el job summary. No falla por ello.

Salida: `autoscaling-validation.json` (`status: PASS | FAIL`), artefacto
`evidence-performance-autoscaling-validation-<run_id>` (30 días). FAIL → exit 1.

## 3. Agregadores

- `stage8-performance-complete`: `needs: [performance-autoscaling-validation]`,
  ejecuta `stage-aggregator-verdict.mjs stage8-performance` con
  `PROD_HPA_ENABLED`. Autorización de skip: solo
  `performance-autoscaling-validation` y solo si `PROD_HPA_ENABLED != 'true'`.
  Cualquier otro skip o failure falla.
- `stage8-complete`: `needs: [stage8-performance-complete]`, modo
  `stage8-complete`, ningún skip autorizado.

## 4. Variables y secretos

| Nombre                                                                                           | Tipo     | Uso                                            |
| ------------------------------------------------------------------------------------------------ | -------- | ---------------------------------------------- |
| `PROD_HPA_ENABLED`                                                                               | variable | `true` si producción tiene HPA (condición)     |
| `STAGING_EKS_CLUSTER` / `PROD_EKS_CLUSTER`                                                       | variable | clústeres EKS para `kubectl`                   |
| `EKS_NAMESPACE`                                                                                  | variable | namespace (default `default`)                  |
| `AUTOSCALING_HPA_NAME`                                                                           | variable | nombre del HPA (default `api`)                 |
| `AUTOSCALING_LOAD_PATH`                                                                          | variable | endpoint de carga (obligatorio en la corrida)  |
| `AUTOSCALING_LOAD_RATE` / `_UP_SECONDS` / `_HOLD_SECONDS` / `_DOWN_SECONDS` / `_OBSERVE_SECONDS` | variable | parámetros de carga y observación              |
| `AUTOSCALING_TARGET_P95_MS`                                                                      | variable | p95 objetivo (si falta, se usa baseline)       |
| `AUTOSCALING_WINDOW_SECONDS`                                                                     | variable | ventana máxima (default 300)                   |
| `PROD_NODE_AUTOSCALING_ENABLED` / `STAGING_NODE_AUTOSCALING_ENABLED`                             | variable | nivel nodo validado o "nivel nodo NO validado" |
| `STAGING_URL`                                                                                    | secreto  | base de la carga                               |
| `PROM_URL` / `PROM_P95_QUERY`                                                                    | secreto  | consulta p95 (Prometheus-compatible)           |

## 5. Pruebas

`scripts/ci/autoscaling-validation.test.mjs`: paridad HPA, behavior explícito,
medición scale-out/p95/scale-in, `nivel nodo NO validado`, CLI fail-closed,
colector con dependencias inyectadas, skip condicional del agregador y wiring
del workflow.

## 6. Pendiente externo

La corrida real con staging y AWS (EKS, Prometheus, HPA habilitado) no se
ejecuta en este entorno. Hasta que exista, el veredicto se valida con pruebas
unitarias y estáticas.
