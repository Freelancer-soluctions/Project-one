# Stage 11 — Feature Flag Kill-Switch

Change `cd-stage11-feature-flag-kill-switch`. **BLOCKING condicional**: si hay
flags que gobiernan rutas de producción, el kill-switch debe existir y
funcionar. Sin gate de merge ni job en `deploy.yml`; excluido de
`stage11-monitoring` / `stage11-complete`. El veredicto BLOCKING se aplica por
la checklist de release-readiness + gate manual (ver §7).

## 1. Decisión de proveedor (task 1.1)

**ADR-001**: **LaunchDarkly Developer** es el proveedor por defecto (SaaS, sin
infraestructura ni coste; 1 proyecto, 3 entornos, 5 conexiones de servicio,
1k MAU cliente, flags ilimitados). **Unleash OSS** es el fallback self-hosted
(1 proyecto, 2 entornos, 5000 flags, AGPL-3.0 v8+; revisión de licencia si se
modifica o sirve). Decisión y límites en `config/feature-flag-kill-switch.json`.
**Pregunta abierta**: confirmar proveedor final y aceptabilidad del SaaS.

## 2. Provisioning y límites de crecimiento (tasks 1.2, 1.5)

- Provisioning gratuito: proyecto LaunchDarkly Developer con entornos
  `development`, `staging` y `production` (las claves de entorno deben
  coincidir con las del pipeline), flags nacen OFF, y secretos:
  - `LAUNCHDARKLY_SDK_KEY` (secret solo servidor; nunca `VITE_*` ni cliente).
  - `LAUNCHDARKLY_API_TOKEN` (secret solo del workflow de toggle).
  - `LAUNCHDARKLY_PROJECT_KEY` (variable) y `FEATURE_FLAG_PROVIDER=launchdarkly`.
- El código del servidor ya incluye los adaptadores y el polling (§3); crear el
  proyecto/cuenta en LaunchDarkly y cargar los secretos es un paso manual
  **pendiente en este entorno**.
- **Límites Developer**: 1 proyecto, 3 entornos, **5 conexiones de servicio**,
  **1k MAU cliente**, flags ilimitados, retención de datos 14 días.
- **Plan de crecimiento**: al superar 5 conexiones o 1k MAU, actualizar a
  **Foundation** (pago por uso; 5 conexiones incluidas, ~$10/conexión/mes y
  ~$8.33/1k MAU/mes anual) o migrar a **Unleash OSS** (1 proyecto, 2 entornos,
  5000 flags, AGPL-3.0; hosting en ECS). Developer no permite pago por uso: al
  superar el límite queda en modo lectura.

## 3. Gating server-side fail-closed y kill-switch sin redeploy (task 1.3)

`apps/server/src/config/feature-flags.ts` (extiende Stage 6 sin romper su
contrato):

- **Contrato base**: todo flag nace OFF; solo `true` booleano explícito enciende;
  sin coerción; inicialización nunca lanza; evaluación por entorno.
- **Proveedores**:
  - `createLaunchDarklyProvider`: polling HTTP a `GET {baseUrl}/sdk/latest-all`
    con `Authorization: <sdk key>`; solo enciende flags con `on === true` y
    `fallthrough` con variación booleana `true` (fail-closed; sin reglas por
    usuario/segmento: flag booleano global por entorno).
  - `createUnleashProvider` (fallback): `GET {url}/api/client/features` con
    token opcional; `enabled === true`.
  - `createFlagProviderFromEnv`: selecciona por `FEATURE_FLAG_PROVIDER`
    (`launchdarkly` | `unleash`); sin variable usa el snapshot `FEATURE_FLAGS`.
- **Kill-switch sin redeploy**: `createLiveFeatureFlags` sondea el proveedor
  cada `FEATURE_FLAG_POLL_INTERVAL_MS` (default **30 s**); `refresh()` actualiza
  el snapshot sin reiniciar el servidor. Un toggle en LaunchDarkly se refleja en
  ≤30 s (o al siguiente refresh) sin redeploy.
- **Fail-closed y ADR-002**: si el proveedor no responde o excede el timeout
  (2 s), el flag queda **OFF** por defecto. Solo flags críticos que declaran
  explícitamente política en `FEATURE_FLAG_FALLBACK_POLICIES` (JSON) o en el
  registro pueden usar:
  - `fail-open` → ON cuando el proveedor no responde;
  - `cached-last-known-good` → último valor conocido (OFF si nunca hubo).
    El registro (`config/feature-flags.registry.json` +
    `scripts/ci/feature-flag-registry.mjs`) exige que un flag con
    `critical: true` declare `fallback` `fail-open` o `cached-last-known-good`
    (ADR-002); el blast radius de una caída del servicio de flags debe evaluarse
    por flag.
- **Arranque**: `apps/server/src/bin/index.ts` usa `initFeatureFlagsFromEnv()`
  (live si hay proveedor; snapshot `FEATURE_FLAGS` si no). Nunca lanza.
- El cliente mantiene su snapshot de build `VITE_FEATURE_FLAGS` fail-closed de
  Stage 6 (sin secretos; no incluye SDK key).

## 4. Permisos y auditoría de toggles (tasks 1.4, 1.6)

- **Permisos restringidos**: por defecto rol `Reader`; solo el grupo
  `platform-operators` con rol `Writer` (Owner/Admin/Writer) puede togglear.
  Developer solo tiene roles integrados (aprobaciones y roles custom son
  Enterprise) → el gate es el grupo de operadores + GitHub Environment con
  revisores para producción.
- **Auditoría del proveedor (task 1.6)**: verificado el **2026-12-20** que
  LaunchDarkly **change history** (antes audit log) está disponible en
  **Developer** con retención de **30 días**; Foundation 30 días; Enterprise
  ilimitado. Fuentes: <https://launchdarkly.com/pricing> y
  <https://launchdarkly.com/docs/home/releases/change-history>.
- **Fallback de auditoría**: como 30 días puede ser insuficiente, cada toggle se
  registra también con `scripts/ci/feature-flag-kill-switch.mjs audit` desde
  `.github/workflows/feature-flag-kill-switch.yml` (artifact
  `evidence-feature-flag-toggle-<run_id>`, 90 días) con `actor`, `timestamp`,
  `reason`, `flag`, `environment`, `enabled`, `provider` y `runId`.
- **Workflow** `feature-flag-kill-switch.yml` (solo `workflow_dispatch`):
  inputs `environment` (`staging|production`), `flag` (`FEATURE_<NAME>`),
  `enabled` (booleano), `reason` (obligatorio); gate
  `vars.FEATURE_FLAG_KILL_SWITCH_ENABLED == 'true'`; `environment:
${{ inputs.environment }}` (revisores para producción); permisos
  `contents: read`. Con LaunchDarkly, aplica el toggle vía REST API
  (`PATCH https://app.launchdarkly.com/api/v2/flags/{project}/{flag}` con
  `environments/{env}/on`); sin token/proyecto falla cerrado. Con Unleash
  (fallback) el toggle se hace en su UI y el run conserva la auditoría.

## 5. Script

`scripts/ci/feature-flag-kill-switch.mjs`:

- `verify [--config config/feature-flag-kill-switch.json] [--now ISO] [--out]`:
  valida configuración (proveedor, límites, upgrade, fallback Unleash, secretos,
  permisos, auditoría 30 d + fallback, gating fail-closed, regla de flags
  críticos, ruta BLOCKING) y el cableado real (adaptadores y
  `initFeatureFlagsFromEnv` en el servidor, `bin/index.ts`, workflow, registro).
  Salida `kind: stage11-feature-flag-kill-switch`, `verdict` (`PASS|FAIL`),
  `checks`, `errors`. Exit 0 `PASS`, 1 `FAIL`, 2 uso/lectura.
- `audit --flag FEATURE_<NAME> --enabled true|false --environment staging|production --actor <login> --reason <texto> [--provider launchdarkly|unleash] [--run-id <id>] [--now ISO] [--out]`:
  escribe la entrada `kind: stage11-feature-flag-audit` con `actor`,
  `timestamp`, `reason`, `flag`, `environment`, `enabled`, `action`
  (`toggle-on|toggle-off`), `provider`, `runId`, `source: workflow_dispatch`,
  `noRedeploy: true`. Entrada inválida → exit 2.
- Exporta: `validateKillSwitchConfig`, `verifyKillSwitch`, `createAuditEntry`;
  constantes `REPORT_KIND`, `AUDIT_KIND`, `DEFAULT_CONFIG_PATH`,
  `DEFAULT_OUT_PATH`, `DEFAULT_AUDIT_OUT_PATH`, `FLAG_NAME_RE`,
  `TOGGLE_ENVIRONMENTS`, `PROVIDERS`, `LD_AUDIT_RETENTION_DAYS`.

## 6. Pruebas

- `apps/server/src/config/feature-flags.kill-switch.unit.test.ts`: parser
  LaunchDarkly/Unleash fail-closed; providers (URL, header, SDK key vacía, HTTP
  503, URL Unleash vacía); `normalizeFallbackPolicies`/`parseFallbackPolicies`;
  live evaluator (toggle sin redeploy vía refresh, fail-closed por defecto,
  fail-open, cached-last-known-good, fallo inicial, polling con fake timers y
  `stop()`, default 30 s); `createFlagProviderFromEnv` e
  `initFeatureFlagsFromEnv` (env snapshot, LaunchDarkly live, Unleash, proveedor
  desconocido, sin SDK key fail-closed).
- `scripts/ci/feature-flag-kill-switch.test.mjs`: config y decisión de
  proveedor; límites/upgrade; verificación de auditoría 30 d + fallback;
  registro (flags críticos con/sin fallback, modos inválidos); `verify` sobre el
  repo real y fallos por archivos faltantes/config; `audit` (campos y
  rechazos); CLI `verify`/`audit` (PASS/FAIL/exit 2); wiring del workflow; doc,
  marca `(exists)` en `§23.3` y ausencia en `deploy.yml`; exports del servidor.
- `scripts/ci/feature-flag-registry.test.mjs`: sin regresiones del contrato
  Stage 6.

## 7. Ruta BLOCKING y estado (tasks 1.7, 2.3)

- **Ruta BLOCKING (task 1.7)**: checklist de release-readiness + gate manual;
  sin merge gate ni miembro del agregador (`stage11-monitoring` /
  `stage11-complete`); el workflow de toggle usa GitHub Environment con
  revisores y el registro/checklist cubre el veredicto.
- **Staging (task 2.3)**: validación local con tests de proveedor simulado
  (toggle refrescado sin redeploy + fail-closed/fallback) y wiring estático.
  **No** se creó el proyecto LaunchDarkly, no se cargaron secretos ni se hizo un
  toggle real en staging en este entorno (pendiente).
