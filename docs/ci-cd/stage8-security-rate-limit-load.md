# Stage 8 — Rate-limit bajo carga legítima (SECURITY)

Cubre el change `ci-stage8-security-rate-limit-load`. **Bloqueante,
condicional**: solo aplica si staging tiene rate-limit activo
(`vars.RATE_LIMIT_LOAD_ACTIVE == 'true'`). Sin rate-limit el job se salta y el
agregador `stage8-performance` autoriza el skip como N/A.

Dueño de "el rate-limit funciona" sigue siendo Stage 7 SECURITY (ráfaga
mínima). Aquí no se repite la ráfaga: se verifica que la carga legítima **no**
dispare 429/503 inesperados.

## 1. Contador propio por identidad

En `e2e/performance/load-test.js` y `e2e/performance/spike-test.js` (ambos
usan el helper reutilizable `e2e/performance/rate-limit-load.js`):

- `http_429`: contador histórico (todos los 429), threshold `count==0`.
- `rate_limit_expected_429`: 429 cuando la tasa ofrecida alcanza o supera el
  límite (excedido por diseño). No falla.
- `rate_limit_unexpected_429`: 429 **dentro** del límite ofrecido → falla.
- `rate_limit_unexpected_503`: 503 bajo carga legítima → falla.
- Cada contador lleva tag `identity` (id de prueba, nunca el token).
- `summary.json` incluye `rateLimit: {active, status, mode, identities,
offeredRatePerSecond, limitPerWindow, offeredPerIdentityPerWindow,
belowLimit, expected429, unexpected429, unexpected503, exemption}` para
  Stage 9.

## 2. Endpoints con y sin identidad

- **Con identidad (API)**: `secrets.RATE_LIMIT_LOAD_IDENTITIES` es un JSON
  `[{"id":"user-1","headers":{"Authorization":"Bearer ..."}},{"id":"user-2",
"cookies":{"session":"..."}}]`. k6 reparte las iteraciones entre identidades
  (`__ITER % identities.length`). La tasa por identidad se topa a
  `0.8 × identityLimit` por ventana (`RATE_LIMIT_LOAD_IDENTITY_LIMIT`,
  default 100) para quedar estrictamente por debajo del límite.
- **Sin identidad (login/OTP)**: una sola IP (un solo generador k6), endpoint
  `RATE_LIMIT_ANON_PATH` y tasa topada a `0.8 × anonLimit` por ventana
  (`RATE_LIMIT_LOAD_ANON_LIMIT`, default 20).
- Ventana configurable con `RATE_LIMIT_LOAD_WINDOW_SECONDS` (default 60).

## 3. Exención (scope-down de staging)

- Solo por **cabecera secreta**: `vars.RATE_LIMIT_EXEMPTION_HEADER` +
  `secrets.RATE_LIMIT_EXEMPTION_SECRET` (nunca en código, logs ni manifiesto).
- Solo en staging (`RUN_ENV=staging`). Nunca en producción.
- Registrada en `docs/ci-cd/stage8-waf-scope-down-manifest.json`.
- `scripts/ci/rate-limit-exemption.mjs` valida manifiesto y configuración:
  rechaza exención por IP (los runners no tienen IP estable), producción,
  cabecera no registrada, secreto ausente o `type != 'header'`. El gate de
  políticas Conftest/Kyverno de Stage 9 (`cd-stage9-policy-waf-ingress`) puede
  reutilizar esta misma regla.

## 4. Jobs

- `performance-load-test-gate`: recibe las variables de rate-limit y ejecuta
  `load-test.js`. El veredicto (`scripts/ci/load-gate-verdict.mjs`) incluye
  `rateLimit` y falla con 429/503 inesperados. `--rate-limit-active` pasa el
  flag al veredicto.
- `performance-rate-limit-load` (condicional,
  `if: vars.RATE_LIMIT_LOAD_ACTIVE == 'true'`): sin carga aparte; descarga el
  artifact `evidence-performance-load-gate-<run_id>`, valida la política de
  exención y emite `rate-limit-load.json`. Sube
  `evidence-performance-rate-limit-load-<run_id>` (`if: always()`).
- `stage8-performance-complete.needs` incluye `performance-rate-limit-load`.
  Skip autorizado solo cuando `RATE_LIMIT_LOAD_ACTIVE != 'true'`.
- Spike (`performance-spike-test`): recibe las mismas variables
  `RATE_LIMIT_*`; `spike-test.js` usa los contadores propios por identidad y
  `spike-verdict.mjs` falla si hay 429/503 inesperados con rate-limit activo
  (los 429 esperados por ráfaga fuera de límite no bloquean). Sin rate-limit
  activo queda N/A. El `rateLimit` se emite en `spike-summary.json`.

## 5. Pruebas

`scripts/ci/rate-limit-load.test.mjs`: identidades (cabecera/cookie), tasa
segura por identidad y anónima 1 IP, clasificación 429 esperado vs inesperado y
503, política de exención (IP/producción/cabecera/manifiesto/CLI), contrato de
`load-test.js` y `spike-test.js`, veredicto de load y de spike, y wiring del
workflow/agregador (load y spike).

## 6. Pendiente externo

La corrida real de load (y spike) con rate-limit activo contra staging (task
3.1) no se ejecuta en este entorno (sin staging, secretos ni límites reales).
