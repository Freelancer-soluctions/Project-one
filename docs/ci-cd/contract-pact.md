# Contract tests (Pact) — Stage 4

Change: `ci-contract-pact` (Stage 4 POST-BUILD INTEGRATE, §23.3 / §36.3.1).

## Estrategia: intra-workspace, sin Pact Broker

Monorepo con un único consumidor interno (`apps/client`) y un proveedor (`apps/server`). No hay consumidor
externo, así que **no se introduce Pact Broker** (design D1, §36.3.6: intra-workspace con contratos
compartidos). Consecuencias:

- Los pacts viven **versionados** en [`contracts/pacts/`](../../contracts/pacts/): son la fuente de verdad que
  verifica el CI y quedan revisables en el PR.
- El job consumer los regenera y los sube como artifact (`pact-contracts-<run_id>`), de modo que un cambio de
  contrato sin actualizar el fichero versionado se detecta en revisión.
- `can-i-deploy` y `record-deployment` **quedan fuera** de este change: van a
  [`ci-contract-pact-broker`](contract-pact-broker.md) (condicionado a broker + consumidor externo) y a
  Stage 6/10 respectivamente.

## Consumer tests (`apps/client`)

- `apps/client/contract/events.pact.test.js`, config dedicada `apps/client/vitest.pact.config.js`
  (`environment: node`, porque Pact levanta un mock server HTTP).
- Comando: `npm run test:pact --workspace=apps/client`.
- Contrato actual de `GET /api/v1/events`:
  - admin autenticado → **200** `application/json`;
  - sin sesión → **401** `application/json`.

El contrato cubre **estado + `Content-Type`**, no el shape completo del body. El shape está cubierto por
`api-contract-linting` (Spectral, estático) y `ci-schemathesis-blackbox` (OpenAPI black-box); duplicarlo en
Pact añadiría un tercer dueño del mismo riesgo y un mantenimiento alto de matchers. Lo que aporta Pact aquí
es consumer-driven: si el cliente espera 200/401 y el proveedor cambia ese comportamiento, el contrato
rompe antes de que lo haga la UI.

## Provider verification (`apps/server`)

- `apps/server/tests/contract/verify-pact.mjs` usa `Verifier` de Pact contra
  `PACT_PROVIDER_URL` y los pacts de `contracts/pacts/`.
- Comando: `npm run test:pact:provider --workspace=apps/server`.
- Estados:
  - `an authenticated admin exists`: firma un JWT real con `SECRETKEY` para el admin sembrado e inyecta
    `Authorization` (reemplaza el placeholder del pact). El admin pasa el guard sin permisos extra.
  - `no authenticated session`: no inyecta nada; exige 401.
- La BD debe estar migrada y sembrada (`prisma migrate deploy` + `prisma db seed`).
- **Fail-closed**: cualquier mismatch de status/header escribe el JUnit en rojo y sale con exit 1.

## CI

| Job                      | Scope           | Qué hace                                                          |
| ------------------------ | --------------- | ----------------------------------------------------------------- |
| `contract-pact-consumer` | client / shared | Corre los consumer tests y sube `pact-contracts-<run_id>`.        |
| `contract-pact`          | server / shared | `docker load` del tar → migra+siembra → arranca → verifica pacts. |

- `contract-pact` **no reconstruye** la imagen: usa el tar del Stage 3, preservando la trazabilidad del
  digest escaneado (misma política que `image-boot-smoke`). Descarga desde el mismo run (sin polling
  cross-workflow).
- Ambos jobs entran en `needs` de `postbuild-tests-complete` y sus skips están autorizados por path-scope
  en `scripts/ci/stage-aggregator-verdict.mjs` (con tests en `npm run test:scripts`).
- **Blocking desde el día 1**, sin advisory ni ratchet: un mismatch falla el stage.
- **Protected path**: los contract tests NO se cuarentenan (§23.3); un flaky se corrige o se revierte.

## Evidencia

Convención `ci-test-evidence`: `evidence-contract-pact-<run_id>` con
`apps/server/reports/junit-contract-pact.xml`, subido con `if: always()` y retención de 30 días. El
verificador de Pact no emite JUnit, así que el wrapper (`verify-pact.mjs`) lo genera, incluido el caso de
fallo, para poder triarlo y vincularlo a un issue.

Presupuesto verificado: verificación completa **~2 s** (2 interacciones) sobre la imagen ya arrancada,
muy por debajo del límite de 3 min del change; el timeout del job es 15 min por el arranque de servicios.

## No duplica

- **Spectral (`api-contract-linting`)**: valida el OpenAPI estático (naming, estructura).
- **Schemathesis (`ci-schemathesis-blackbox`)**: explora el contrato OpenAPI contra la API real.
- **Pact (este change)**: expectativas del consumidor (status/`Content-Type`) y su verificación contra el
  artefacto del Stage 3.

## Rollback

Revertir el commit. No hay infraestructura externa que limpiar (sin broker).
