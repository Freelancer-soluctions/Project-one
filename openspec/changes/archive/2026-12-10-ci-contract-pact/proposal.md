## Why

La guía §23.3 Stage 4 (POST-BUILD INTEGRATE) y §36.3.1/36.3.6 listan Contract Tests (Pact) como gate de integración.
Pact (docs.pact.io) define la verificación del proveedor en el pipeline de PR. Para monorepo, §36.3.6 permite
intra-workspace contracts vía MSW/Pact handlers compartidos. Hoy solo existe `api-contract-linting` (Spectral, estático),
no consumer-driven contracts.

**Decisión de alcance (rework tras review):** este change cubre **solo la verificación del proveedor intra-workspace**
(pacts como artefactos versionados o pasados por artifact entre job client y server). `can-i-deploy` y `record-deployment`
se mueven a un change dedicado (`ci-contract-pact-broker`) condicionado a existir Pact Broker y consumidor externo.

## What Changes

- **Consumer tests en `apps/client`**: tests que generan los pacts (consumer side) — hoy no existen.
- **Verificación del proveedor (Pact) en PR**: el servidor (proveedor) verifica los contratos publicados por el
  consumidor (client) en CI, contra el artefacto del Stage 3 (transfer-package).
- **Pacts como artefactos versionados**: pasados por artifact entre job client y server (o commiteados en el repo).
- **BREAKING**: No aplica.

## Capabilities

### New Capabilities

- `ci-contract-pact`: Consumer-driven contracts (Pact) intra-workspace en Stage 4 — consumer tests en `apps/client` +
  verificación del proveedor en PR. Sin can-i-deploy/record-deployment (movidos a change dedicado).

### Modified Capabilities

- Ninguna: `api-contract-linting` (Spectral) queda intacto (estático vs dinámico).

## Systemic wiring (Stage 4 conventions)

> Convención centralizada: [`docs/ci-cd/stage4-wiring-conventions.md`](../../../docs/ci-cd/stage4-wiring-conventions.md) (change `ci-stage4-wiring-conventions`).

- **Agregador**: el job SHALL entrar en `needs` de `postbuild-tests-complete` y autorizar su path-scope en
  `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-tests`), con tests `npm run test:scripts`.
- **Consumo del artefacto**: SHALL consumir `transfer-package` (tar → `docker load`), mismo patrón que `image-boot-smoke`.
- **Evidencia**: SHALL adoptar la convención `evidence-<job>-<run_id>` de `ci-test-evidence`.
- **Flaky protected paths**: los contract tests NO se cuarentenan (§23.3, protected paths: auth, pagos, migraciones DB,
  contract tests, security gates).

## Impact

- **`apps/client`**: nuevos consumer tests que generan pacts.
- **`apps/server`**: verificación del proveedor contra los pacts.
- **`ci.yml`**: job en Stage 4 (POST-BUILD) que verifica el proveedor (consume transfer-package).
- **No afecta**: producción, staging, ni flujos de la aplicación.

## Non-goals (fuera de alcance de este change)

- `can-i-deploy` (PR y por entorno) → change dedicado `ci-contract-pact-broker` (condicionado a broker + consumidor externo).
- `record-deployment` (post-deploy) → Stage 6/10, fuera de Stage 4.
- DAST (Stage 7).
- No toca las cajas SECURITY/QUALITY del Stage 4.

## Riesgos

- **Sin consumidor externo**: si solo hay intra-workspace, el alcance se reduce a MSW/Pact handlers compartidos.
- **Dónde se guardan los pacts**: decisión resuelta aquí → artefactos versionados o pasados por artifact entre jobs.
- **Complejidad**: puede dividirse en "consumer tests" y "provider verification" si el alcance es grande.

## Dependencias

- Depende del build (Stage 3) para la verificación del proveedor.
- Depende de MSW/Pact handlers compartidos (§36.3.6) o Pact Broker (si consumidor externo).
- No depende de otros changes abiertos.
