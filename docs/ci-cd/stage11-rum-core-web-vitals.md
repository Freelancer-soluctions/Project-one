# Stage 11 — RUM Core Web Vitals

Change `cd-stage11-rum-core-web-vitals`. **BLOCKING con skip condicional**: RUM
es la señal de calidad de producción del frontend. Si no hay frontend
(`vars.FRONTEND_ENABLED != 'true'`), el job `cd-stage11-rum-core-web-vitals` se
**salta** (skip condicional, no fallo). Config SSOT:
`config/rum-core-web-vitals.json`.

## 1. `web-vitals` en el cliente (task 1.1)

- Dependencia `web-vitals` (`6.2.3`) agregada en `apps/client/package.json`.
- Módulo `apps/client/src/config/rum.js`: usa `onCLS`, `onINP`, `onLCP`,
  `onFCP` y `onTTFB` para recoger las 5 métricas Core Web Vitals (`LCP`, `INP`,
  `CLS`, `FCP`, `TTFB`).
- Cableado en `apps/client/src/main.jsx` (`rum.init` diferido a idle dentro de
  `initObservability`).
- Un fallo de `init` o de export se loguea como warning y nunca bloquea ni
  lanza; sin endpoint válido o sin frontend el RUM es no-op (fail-closed).

## 2. Endpoint Grafana Faro o endpoint propio (task 1.2; ADR-001)

- **Grafana Faro (default)**: `VITE_FARO_ENDPOINT` (por ejemplo
  `https://faro-collector-...grafana.net`); el módulo agrega `/collect` si falta
  y envía `POST` con payload `meta` + `measurements` + `events`.
- **Endpoint propio (fallback)**: `VITE_RUM_ENDPOINT`; envía `POST` JSON con
  `metric`, `value`, `rating`, `navigationType`, `path` (sin query string) y
  `timestamp`.
- Variables documentadas en `apps/client/.env.example`:
  `VITE_FRONTEND_ENABLED`, `VITE_FARO_ENDPOINT`, `VITE_RUM_ENDPOINT`,
  `VITE_RUM_APP_NAME`, `VITE_RUM_CONSENT`.
- Si Faro y propio están definidos, Faro gana; si Faro falta o es inválido, se
  usa el endpoint propio; si ninguno es válido, RUM queda deshabilitado.

## 3. Privacidad (task 1.3; ADR-002)

- **Sin PII**: los payloads solo llevan nombre de métrica, valor, rating,
  navigationType, path sin query string y timestamp. Se excluye `id` de la
  métrica y cualquier email/nombre.
- **Sin cookies**: el export usa `fetch` con `credentials: 'omit'`; el módulo no
  lee ni escribe `document.cookie`.
- **Consentimiento para user meta**: `setUserMeta` rechaza datos sin
  `VITE_RUM_CONSENT=true`; con consentimiento solo acepta claves permitidas
  (`role`, `plan`, `segment`) y filtra claves de PII (email, nombre, teléfono,
  dirección, userId, etc.).
- El script `verify` falla si la privacy de la config, la `.env.example` o el
  módulo pierden estas garantías.

## 4. Activación condicional FRONTEND_ENABLED (tasks 1.4, 1.6; ADR-002)

- **Cliente**: `rum.js` solo activa si `VITE_FRONTEND_ENABLED === 'true'` y hay
  endpoint válido. Con `false` o ausente devuelve
  `{ enabled: false, skipped: true, reason: 'frontend-disabled' }`, no registra
  handlers de web-vitals y no envía red.
- **CI (`deploy.yml`)**: job `cd-stage11-rum-core-web-vitals` con
  `if: success() && vars.FRONTEND_ENABLED == 'true'`. Sin frontend el job queda
  **skipped** (no failure). Con frontend corre
  `node scripts/ci/rum-core-web-vitals.mjs verify` y sube
  `evidence-stage11-rum-core-web-vitals-<run_id>` (90 días).
- **Skip path**: `scripts/ci/rum-core-web-vitals.mjs activation
--frontend-enabled <true|false>` devuelve `PASS` con `true` y `SKIPPED` con
  cualquier otro valor (exit 0 en ambos). El test de skip path del cliente y el
  del script cubren el escenario Frontend disabled.
- **Agregador**: contrato exportado en `STAGE11_AGGREGATOR_REGISTRATION`
  (`mode: stage11-monitoring`, `root: stage11-complete`,
  `conditionalSkip: { flag: FRONTEND_ENABLED, skipWhen: FRONTEND_ENABLED != 'true' }`);
  `ci-stage11-aggregator-topology` debe registrarlo.

## 5. Cota free-tier Grafana Faro (task 1.5)

- Documentado en `config/rum-core-web-vitals.json` (`freeTier`): **50 000
  sesiones/mes** (`50k sessions`) gratuitas de Grafana Faro.
- **Estado de la cota: `unverified-pending-confirmation`** — no se verificó en
  la consola de Grafana Cloud en este entorno (sin cuenta/credenciales). Queda
  pendiente confirmar el límite real y monitorear el consumo antes de producción.
- `monitoringRequired: true`: el script falla si la cota, el estado
  `unverified-pending-confirmation` o la nota de monitoreo desaparecen.

## 6. Verificación y pruebas (tasks 2.1, 2.2, 2.3)

- `node scripts/ci/rum-core-web-vitals.mjs verify --config config/rum-core-web-vitals.json --out stage11-reports/rum-core-web-vitals.json`:
  valida config, dependencia `web-vitals`, módulo cliente, cableado `main.jsx`,
  `.env.example`, test unitario, docs, trazabilidad, job de `deploy.yml`,
  skip path y contrato de agregador. Exit 0 `PASS`, 1 `FAIL`, 2 uso/lectura.
- `apps/client/src/config/rum.unit.test.js`: 16 tests de config, endpoints,
  privacidad/consentimiento, export, fallos y skip path con frontend disabled.
- `scripts/ci/rum-core-web-vitals.test.mjs`: config y rechazos, integración
  cliente, skip path, `verify` sobre el repo real, wiring del job y CLI.
- **Validación del flujo RUM (task 2.3)**: el flujo de payloads Faro/propio se
  valida localmente con tests unitarios (frontend habilitado → recolección y
  export; frontend deshabilitado → skip). **No** se envió tráfico real a un
  colector Grafana Faro ni a staging con frontend habilitado en este entorno
  (sin endpoint/cuenta provisionados); queda pendiente cargar
  `VITE_FRONTEND_ENABLED=true` y `VITE_FARO_ENDPOINT` (o `VITE_RUM_ENDPOINT`) en
  el build de staging y confirmar la llegada de métricas.

## 7. Límites

- La cota real de Grafana Cloud RUM/Faro no está verificada
  (`unverified-pending-confirmation`); 50k sesiones/mes es la cifra documentada
  a confirmar.
- No se validó el esquema exacto del colector Grafana Cloud Faro en vivo; el
  payload Faro se valida de forma estática/unit test y el endpoint propio es el
  fallback simple.
