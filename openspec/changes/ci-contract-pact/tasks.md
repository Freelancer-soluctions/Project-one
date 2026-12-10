## 0. Systemic wiring (Stage 4 conventions)

- [x] 0.1 Añadir el job a `needs` de `postbuild-tests-complete` y autorizar su path-scope (`repo-discovery.outputs.server|shared`)
      en `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-tests`) + tests `npm run test:scripts`.
- [x] 0.2 Consumir `transfer-package` (tar → `docker load`) con polling al run de Build y presupuesto testado
      (`workflow-polling-budget.test.mjs`).
- [x] 0.3 Adoptar convención de evidencia `evidence-<job>-<run_id>` (ci-test-evidence).
- [x] 0.4 D1 resuelto: broker vs sin broker → sin broker en este change (intra-workspace, MSW handlers). Pact Broker + can-i-deploy + record-deployment quedan en `ci-contract-pact-broker`.
- [x] 0.5 Añadir task explícito: consumer tests en `apps/client` que generen los pacts.

## 1. Consumer tests en apps/client:

- [x] 1.1 Crear consumer tests en `apps/client` que generen los pacts (consumer side).
- [x] 1.2 Publicar los pacts como artefactos versionados o pasarlos por artifact al job del proveedor.

## 2. Verificación del proveedor en PR (Stage 4)

- [x] 2.1 Añadir job en Stage 4 (POST-BUILD) que consume el transfer-package (tar → docker load) y verifica el proveedor.
- [x] 2.2 Verificar que si falla, el job falla.
- [x] 2.3 Wiring a `postbuild-tests-complete` + path-scoping `server|shared`.

## 3. Verificación

- [x] 3.1 Verificar que la verificación del proveedor corre en < 3 min.
- [x] 3.2 Verificar que no duplica `api-contract-linting` (Spectral) ni `ci-schemathesis-blackbox`.

## 4. Documentación

- [x] 4.1 Documentar la estrategia (MSW vs Pact Broker) y el alcance (sin can-i-deploy/record-deployment).
- [x] 4.2 Referenciar el change dedicado `ci-contract-pact-broker` para can-i-deploy/record-deployment.
