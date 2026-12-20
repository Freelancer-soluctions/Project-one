# Stage 10 — Canary Strategy

Change `cd-stage10-canary-strategy`. **Bloqueante (canary); alternativas
opt-in.** Implementa el item 5 de la caja DEPLOY Stage 10 (§14.9 y diagrama
§23.3).

## 1. Estrategia por defecto: canary

- **Canary es la estrategia por defecto para todos los servicios**, con Argo
  Rollouts `Rollout` CRD (`deploy/argo-rollouts/rollout.yaml`, steps
  5→25→50→100 con su `analysis`).
- Un servicio sin entrada en el registro usa canary.
- El Rollout CRD debe declarar `spec.strategy.canary` o
  `spec.strategy.blueGreen` (una sola). `spec.strategy` ausente o ambas a la
  vez → FAIL (fail-closed).

## 2. Registro por servicio (blue-green / rolling opt-in)

Archivo `deploy/strategies/registry.json`:

```json
{
  "version": 1,
  "defaultStrategy": "canary",
  "services": {
    "project-one-api": { "strategy": "canary" }
  }
}
```

Reglas (validadas por el gate, fail-closed):

- `defaultStrategy` debe ser `canary`. Otro valor → FAIL.
- Estrategias permitidas: `canary`, `blue-green`, `rolling`.
- `blue-green` o `rolling` son opt-in y exigen `adr` (ruta relativa al repo)
  a un ADR **dentro del repositorio** que exista y mencione el servicio y la
  estrategia. Sin ADR, ADR inexistente o fuera del repo → FAIL.
- Un servicio registrado como `rolling` no debe usar un Rollout CRD
  canary/blue-green (rolling usa un Deployment estándar). → FAIL.
- Un Rollout con `blueGreen` sin registro `blue-green` → FAIL (alternativa no
  registrada).
- La convención de ADR del repo es `docs/requirements-engineering/adr/`
  (p. ej. `docs/requirements-engineering/adr/<servicio>-blue-green.md`).

## 3. Prerrequisito del router de trafico

- Sin router de trafico los pesos son **best-effort por replicas**
  (`router.status: BEST-EFFORT`, `trafficWeights: replica-best-effort`,
  warning documentado; no bloquea).
- Si se entrega el estado del router (`--router-status <json|ruta>` o
  variable `STAGE10_ROUTER_STATUS`), debe tener `provider` `alb` o
  `gateway-api` y `ready: true`. Si no está listo o el proveedor es invalido
  → FAIL (fail-closed).
- El router real (ALB o Gateway API) lo define `cd-stage10-traffic-router`.

## 4. Script gate

`scripts/ci/stage10-canary-strategy.mjs` (solo Node + `yaml`):

- Entradas: `--manifests <dir>` (default `deploy/argo-rollouts`, repetible),
  `--registry <json>` (default `deploy/strategies/registry.json`),
  `--router-status <json|ruta>` (o `STAGE10_ROUTER_STATUS`), `--now`, `--out`
  (default `stage10-reports/canary-strategy.json`).
- Salida: reporte `kind: stage10-canary-strategy` con `verdict`
  (`PASS | FAIL`), `strategy` (`defaultStrategy`, `services`), `router`
  (`status`, `provider`, `ready`, `trafficWeights`), `manifests`,
  `warnings`, `errors`.
- Exit: 0 PASS, 1 FAIL, 2 error de uso.

Checks (fail-closed):

1. Registro: `version: 1`, `defaultStrategy: canary`, estrategia conocida,
   ADR documentada para blue-green/rolling.
2. Rollout CRD: `apiVersion` `argoproj.io/*`, `metadata.name`, una estrategia
   declarada, coherente con el registro (o con el default canary); al menos un
   Rollout en los manifests.
3. Router: ausente → best-effort documentado; presente → READY con proveedor
   valido.

## 5. Job en `deploy.yml`

- `cd-stage10-canary-strategy` en Stage 10 DEPLOY,
  `needs: [cd-stage10-db-expand]`, `if: success()`,
  `permissions: { contents: read }`, `timeout-minutes: 10`.
- Ejecuta el script con `deploy/argo-rollouts`,
  `deploy/strategies/registry.json` y `vars.STAGE10_ROUTER_STATUS` (opcional).
- Sube `evidence-stage10-canary-strategy-<run_id>` (retencion 90 d).
- `cd-stage10-db-expand`: job real definido por el change
  `cd-stage10-db-expand` (migracion EXPAND en produccion). Este change lo
  enlaza con `needs: [cd-stage10-db-expand]`.
- Agregador: membership declarada aqui; el registro en `stage10-deploy-*`
  (`needs`) solo lo escribe `cd-stage10-deploy-aggregator-topology`.

## 6. Pruebas

`scripts/ci/stage10-canary-strategy.test.mjs`: registro valido, default no
canary, estrategia desconocida, opt-in sin ADR, ADR inexistente/ajena/incompleta
y ADR valida; Rollout canary por defecto, servicio sin entrada, blue-green sin
registro, blue-green registrado con ADR, rolling con Rollout (FAIL), rolling con
canary en otro servicio, sin Rollout, `apiVersion` invalida, estrategia
ambigua/ausente; router ausente (best-effort), READY ALB/Gateway API, no listo,
proveedor invalido; gate y CLI (PASS 0, FAIL 1, router inline/env, manifests o
registro ausentes) y wiring del job en `deploy.yml`.

## 7. Limites

- La validacion con kubeval / `kubectl argo rollouts lint` (task 2.1) no se
  ejecuto: no hay cluster Argo Rollouts ni CLI instalado en este entorno. El
  gate hace validacion estatica de manifiestos (apiVersion, kind, metadata,
  estrategia).
- No hay rollout real de produccion; el registro por servicio y el router se
  validan de forma estatica/simulada.
- El wiring completo al deploy a produccion (agregadores `stage10-deploy-*`)
  depende de `cd-stage10-deploy-aggregator-topology`.
