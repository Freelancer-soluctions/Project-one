# Stage 10 — Production Smoke Tests

Change `cd-stage10-production-smoke`. **Bloqueante (gate de release).**
Implementa el box TESTING de Stage 10 (§14.10 y diagrama §23.3): journeys
criticos **solo lectura** por la ruta publica real, despues del 100% promovido
y de la invalidacion de CDN.

## 1. Reglas

- **Precondicion** (D1, D11): el job `testing-production-smoke` usa
  `needs: [cd-stage10-cdn-invalidation]`, `if: always()` y una precondicion
  explicita: 100% promovido (`STAGE10_ROLLOUT_WEIGHT` = 100) Y paso CDN
  completado (`cd-stage10-cdn-invalidation.result == 'success'` y reporte CDN
  con verdict `PASS`, `N/A` o `ADVISORY`). Un fallo advisory de CDN (exit 0)
  no salta ni bloquea falsamente el gate.
- **Suite** (D2): subconjunto `@smoke-prod` restringido a lectura. Guard
  estatico anti-escritura: falla si un spec `@smoke-prod` contiene acciones de
  escritura (`create/crear/crea`, `persist/persistir`, `charge/cobrar`,
  `notify/notificar`, `save/guardar`, llamadas `.post/.put/.patch/.delete` o
  `method: 'POST|PUT|PATCH|DELETE'`). Los comentarios se ignoran.
- **Identidad dedicada** (D3, D5): `SMOKE_PROD_EMAIL` /
  `SMOKE_PROD_PASSWORD` (secretos de repo en plan Free privado). Nunca la
  cuenta admin/cliente: si coincide con `E2E_ADMIN_EMAIL` → FAIL.
- **Trafico marcado** (D4): header `X-Smoke-Prod: true` y User-Agent
  `project-one-smoke-prod/1.0` (excluido de KPI/SLO de Stage 11).
- **Timeout y fail-fast** (D6): total 120-300 s (`SMOKE_PROD_TIMEOUT_SECONDS`,
  default 180 s), `globalTimeout` en Playwright y `maxFailures: 1`.
- **Reintentos 0** (D7): `retries: 0`; un test flaky se registra como
  ADVERTENCIA visible en el reporte, nunca se silencia.
- **Evidencia** (D8): JUnit (`reports/junit-smoke-prod.xml`) + traces
  (`reports/test-results-smoke-prod`) en el artifact
  `evidence-stage10-production-smoke-<run_id>` (90 dias). El Deployment event
  record la referencia con `smokeEvidenceRef`
  (`STAGE10_SMOKE_EVIDENCE_REF`). Si falta el JUnit o no hay tests → FAIL.
- **Fallo** (D9): trigger de rollback [FF] o roll-forward [F1]. Blue-green:
  solo si `scaleDownDelaySeconds > duracion smoke + invalidacion CDN`
  (default 30 s insuficiente → roll-forward [F1]). Canary: solo si el
  mecanismo se probo en staging (`STAGE10_CANARY_ROLLBACK_PROVEN=true`);
  si no → roll-forward [F1]. Si revertir ya no es seguro
  (`STAGE10_ROLLBACK_SAFE=false`) → roll-forward [F1].

## 2. Script

`scripts/ci/stage10-production-smoke.mjs` (modos `--mode`):

- `guard` (default): descubre specs `@smoke-prod` y aplica el guard
  anti-escritura; valida la config Playwright (grep `@smoke-prod`, retries 0,
  trace `retain-on-failure`, JUnit, `globalTimeout`, `maxFailures: 1`, marca
  de trafico, sin `webServer`), identidad y trafico marcado; rango de timeout.
  Salida `kind: stage10-production-smoke`.
- `precondition`: lee `NEEDS` (`--needs-file` o env) y el reporte CDN;
  valida 100% + CDN completado. Salida `kind:
stage10-production-smoke-precondition`.
- `result`: lee JUnit, calcula totales y tests flaky; PASS solo si exit
  `success`, al menos un test y cero fallos. Salida `kind:
stage10-production-smoke-result` con `evidence.ref`.
- `action`: calcula rollback [FF] o roll-forward [F1] segun estrategia y
  seguridad; ejecuta el comando solo si `--dry-run` no esta y
  `STAGE10_ROLLBACK_EXECUTE=true`. Salida `kind:
stage10-production-smoke-action`.
- Exit: 0 PASS, 1 FAIL, 2 error de uso/escritura.

## 3. Playwright y fixtures

- `e2e/playwright.smoke-prod.config.js`: `grep: /@smoke-prod/`, `retries: 0`,
  `trace: 'retain-on-failure'`, reporter `junit`, `globalTimeout`,
  `maxFailures: 1`, `webServer: undefined` (ruta publica real, siempre
  remoto), `extraHTTPHeaders: { 'X-Smoke-Prod': 'true' }` y `userAgent`
  marcado.
- `e2e/tests/production-smoke.spec.js`: journeys `@smoke-prod` de solo lectura
  (ruta publica de sign-in, dashboard con identidad read-only, listado de
  pedidos).
- `e2e/fixtures/test-data.js`: `smokeProdCredentials()` lee
  `SMOKE_PROD_EMAIL`/`SMOKE_PROD_PASSWORD`; ausentes o iguales a la cuenta
  admin → fail-closed.

## 4. Job en `deploy.yml`

- `testing-production-smoke` (Stage 10 TESTING),
  `needs: [cd-stage10-cdn-invalidation]`, `if: always()`,
  `permissions: { contents: read }`, `timeout-minutes: 15`.
- Pasos: descarga el reporte CDN (`evidence-stage10-cdn-invalidation-<run_id>`),
  precondicion, setup monorepo, Playwright Chromium, guard estatico, ejecucion
  `npx playwright test --grep @smoke-prod --config=playwright.smoke-prod.config.js`
  con `timeout 180s` y `BASE_URL=secrets.PROD_URL`, resultado (JUnit +
  evidence ref), accion en fallo (`if: failure()`) y upload del artifact
  `evidence-stage10-production-smoke-<run_id>` (`if: always()`, 90 dias).
- Agregador: membership en `stage10-deploy-testing` (dueño
  `cd-stage10-deploy-aggregator-topology`); `deploy-production.needs` engancha
  el agregador, no el job individual (sin ciclo).

## 5. Pruebas

`scripts/ci/stage10-production-smoke.test.mjs`: guard anti-escritura (spec
valido, spec con escritura, verbos de dominio y metodos HTTP, comentarios
ignorados, sin specs `@smoke-prod`), config Playwright, rango de timeout,
identidad y trafico marcado, precondicion (PASS, ADVISORY, N/A, skipped, peso
< 100, reporte ausente/FAIL), JUnit y flaky visible, resultado, accion en fallo
(blue-green, canary probado/no probado, roll-forward, ejecucion inyectada),
CLI de los 4 modos y wiring del job/artifact/record/agregador en `deploy.yml`.
