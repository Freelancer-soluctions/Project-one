# Stage 11 — Dead-man's switch para jobs programados

Change `ci-stage11-dead-man-switch`. Veredicto **BLOCKING**: control de
seguridad para jobs programados. **Excluido** de los agregadores
`stage11-monitoring` y `stage11-complete` y sin job en `deploy.yml` (watchdog
externo, según `ci-stage11-aggregator-topology`). Cada workflow con `schedule:`
emite un latido **al completar** (ADR-002); la alarma de frescura (ping ausente)
vive **fuera** de GitHub Actions. Owner: `platform-team`.
Config SSOT: `config/dead-man-switch.json`.

## 1. Selección de la herramienta de heartbeat (task 1.1; ADR-001)

Se selecciona **Healthchecks.io** con plan gratuito **Hobbyist**: 20 checks,
100 entradas de log por job, heartbeat tipo cron y alertas por email/webhook.
Es la opción recomendada en `design.md` ADR-001.

- **ToS verificado el 2026-12-22** en `stage11-uptime-sla-reporting.md` §1
  (https://healthchecks.io/terms, `verified-with-caveat`; mitigación: el
  software Healthchecks es BSD-3 y se puede **self-host** sin coste si el ToS
  cambia).
- **Alternativas descartadas**: Better Stack free (10 checks) y Cronitor free
  (5 checks) — caps menores que los 20 de Healthchecks.io.
- **ADR-002**: ping **al completar** el workflow (no al inicio), en éxito o
  fallo. La ping URL es una **credencial**: se guarda en el secret de Actions
  `HEALTHCHECKS_PING_URL_<SUFFIX>` (y `HEALTHCHECKS_PING_URL` para el change
  pareado) y nunca se imprime en logs ni reportes.
- El cambio pareado `cd-stage11-uptime-sla-reporting` ya verificó el ToS y
  aprobó el proveedor; este change reutiliza esa decisión (no se repite).

### Auditoría de cap (hallazgo para task 1.2)

El repo tiene **30 workflows con `schedule:` activo** (verificado 2026-12-22;
29 con job `dead-man-ping` + `synthetic-monitoring.yml`, que ya tenía el step
`Heartbeat watchdog (Healthchecks.io)` del change pareado), pero el cap free de
Healthchecks.io es de **20 checks**: el modelo "un check por workflow" **no cabe
en el plan gratuito hosted** (`withinFreeCap=false`, `overflow=10`). Opciones
(pendiente de decisión antes del provisioning):

1. **Self-host** de Healthchecks (BSD-3, sin coste) → checks ilimitados; el
   script lo soporta con `provision --base-url <url> --apply`.
2. **Agrupar checks** por frecuencia/categoría (diarios / semanales /
   mensuales) → ≤ 20 checks, menos granularidad por workflow.
3. **Reducir alcance** a los 20 workflows críticos.

**Provisioning real**: pendiente — no se creó la cuenta ni los secrets en este
entorno (`pending-external-account`). `provision --apply` contra el endpoint
hosted se niega en cerrado a crear más de 20 checks.

## 2. Ping en cada workflow programado (task 1.3)

Los **30 workflows con `schedule:`** tienen heartbeat:

- 29 workflows: job final `dead-man-ping` (`if: always() && github.event_name
== 'schedule'`, `needs` = todos los demás jobs, `curl -fsS --retry 3
--max-time 10`, secret `HEALTHCHECKS_PING_URL_<WORKFLOW>`). Solo corre en
  corridas programadas (un cron desactivado no se enmascara con pings de otros
  triggers) y pinguea aunque otros jobs fallen.
- `synthetic-monitoring.yml`: step final `Heartbeat watchdog
(Healthchecks.io)` con `if: always()` y secret `HEALTHCHECKS_PING_URL` (change
  pareado `cd-stage11-uptime-sla-reporting`).
- Si el secret no existe, el ping emite un warning y no rompe el workflow
  (estado pendiente de provisioning).

## 3. Script y subcomandos

`scripts/ci/dead-man-switch.mjs`:

- `plan`: escanea `.github/workflows`, calcula el periodo desde el cron
  (`cronPeriodMinutes`), arma un check por workflow (nombre/slug
  `project-one-<workflow>`, secret esperado) y reporta el hallazgo de cap
  (`scheduledCount=30`, `freeCheckCap=20`, `withinFreeCap=false`,
  `overflow=10`), `missingHeartbeat` e `invalidHeartbeats`.
- `provision [--apply] [--base-url URL] [--secrets-out path]`: dry-run por
  defecto (sin red). Con `--apply` exige `HEALTHCHECKS_API_KEY`, lista checks
  existentes (`GET /checks/` con `X-Api-Key`), crea los faltantes (`POST`) y
  valida que la respuesta traiga `ping_url`. Las ping URLs se guardan solo en
  `--secrets-out` (modo 0600) y **nunca** aparecen en el reporte. Fail-closed
  si el endpoint hosted excedería el cap gratuito (usar self-host con
  `--base-url` o agrupar/limitar).
- `evaluate --input <json> [--now ISO]`: evalúa frescura del ping (`lastPingAt`,
  `cron`, `graceMinutes`): `UP` (< periodo), `LATE` (≤ periodo + gracia) o
  `DOWN` (> periodo + gracia → `alert: true`). Es la lógica del dead-man's
  switch que ejecuta Healthchecks.io; permite validarla con fixture sin cuenta.
- `verify`: valida config, cobertura de heartbeat de los 30 workflows con cron,
  condición `schedule` + `needs` completos, secret por workflow, gracia (900
  min) > retraso máximo esperado del cron de GitHub Actions (840 min = 14 h),
  docs/trazabilidad, mark del pipeline, exclusión de `deploy.yml`/agregadores y
  fixture de ping perdido. Salida `kind: stage11-dead-man-switch-verify`.

Exit: 0 PASS/OK; 1 FAIL/guard; 2 uso/lectura/escritura.

## 4. Verificación de la alerta (task 1.4)

`config/dead-man-switch.sample-ping.json`: último ping
`2026-12-20T03:00:00Z`, cron diario `0 3 * * *` (periodo 1440 min) y gracia
900 min; evaluado con `--now 2026-12-22T00:00:00Z` (45 h sin ping > 24 h + 15 h
= 39 h) → `DOWN`, `alert: true`. La alerta real (email/webhook) vive en la
cuenta de Healthchecks.io y queda **pendiente** (`pending-external-account`).

## 5. Activación y validación local (tasks 1.2, 1.4, 2.3; pendiente)

Comandos locales:

```bash
node scripts/ci/dead-man-switch.mjs plan
node scripts/ci/dead-man-switch.mjs evaluate \
  --input config/dead-man-switch.sample-ping.json \
  --now 2026-12-22T00:00:00Z
node scripts/ci/dead-man-switch.mjs verify --now 2026-12-22T00:00:00Z
```

Provisioning real (pendiente de cuenta/API key y decisión de cap):

```bash
HEALTHCHECKS_API_KEY=<api-key> node scripts/ci/dead-man-switch.mjs provision \
  --apply --secrets-out .dead-man-secrets.json
# Configurar los secrets en GitHub sin imprimir las ping URLs:
jq -r '.secrets[] | @sh "gh secret set \(.secretName)"' .dead-man-secrets.json
```

**No se ejecutó** el provisioning real, ni un ping real a Healthchecks.io, ni la
alerta en staging: la cuenta/checks/secrets están pendientes
(`pending-external-account`, **unverified**). La validación local usa el
fixture y `verify`.
