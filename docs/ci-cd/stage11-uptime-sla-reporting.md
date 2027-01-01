# Stage 11 — Uptime SLA Reporting + Watchdog externo

Change `cd-stage11-uptime-sla-reporting`. Veredicto **ADVISORY**: reporte y
notificación; el job debe seguir ejecutando y notificar. **Excluido** de los
agregadores `stage11-monitoring` y `stage11-complete` y sin job en
`deploy.yml` (watchdog externo, según `ci-stage11-aggregator-topology`).
Config SSOT: `config/uptime-sla-reporting.json`. Owner: `platform-team`.

## 1. Proveedor del watchdog (task 1.1; ADR-001)

Se elige **Healthchecks.io** con plan gratuito **Hobbyist**: 20 checks, 100
entradas de log por job, heartbeat tipo cron y alertas por email/webhook. El
ping URL se guarda como secret de GitHub `HEALTHCHECKS_PING_URL`.

**Verificación de ToS (2026-12-22):**

- Terms of Service: https://healthchecks.io/terms (última actualización
  `2026-11-19`). No contiene una cláusula que prohíba el uso comercial.
- Pricing: https://healthchecks.io/pricing (Hobbyist $0/mes, 20 checks).
- FAQ: https://healthchecks.io/faq/ indica que Hobbyist está pensado para uso
  personal, que el uso comercial se tolera y que las empresas deberían pasar a
  Business. Resultado: **verificado con caveat** (`verified-with-caveat`).
- Mitigación: el software Healthchecks es BSD-3 y se puede self-host sin
  coste si el ToS cambia o se requiere uso comercial pleno.
- **UptimeRobot free se descarta**: no incluye heartbeat/cron y su ToS es
  contradictorio sobre uso comercial.
- Alternativas: Better Stack free (10 checks) y Cronitor free (5 checks).

**Provisioning real**: pendiente crear el check cron en Healthchecks.io y
guardar `HEALTHCHECKS_PING_URL` en GitHub. No se creó la cuenta en este
entorno (`pending-external-account`).

## 2. Heartbeat en synthetic-monitoring.yml (task 1.2; ADR-002)

El workflow `.github/workflows/synthetic-monitoring.yml` incluye el step final
`Heartbeat watchdog (Healthchecks.io)` con `if: always()`:

```bash
curl -fsS --retry 3 --max-time 10 "$HEALTHCHECKS_PING_URL"
```

- El ping se envía **al completar** el job (no al inicio), en éxito o fallo.
- Si el secret no existe, el step emite un warning y no rompe el job (estado
  pendiente de provisioning).
- Check cron en Healthchecks.io: `0 */6 * * *` (6 h), periodo 360 min.
- **Tolerancia**: gracia de **900 min (15 h)** > retraso máximo esperado del
  cron de GitHub Actions de **14 h (840 min)**. La alerta `DOWN` salta cuando
  pasan 6 h + 15 h = 21 h sin ping. Así una demora de 8-14 h no genera falso
  positivo.

## 3. Uptime desde tráfico real (task 1.3; ADR-003)

El uptime se calcula con **tráfico real de usuario**, no solo con synthetic:

- **Target**: **99.9%**.
- **Ventana**: móvil (rolling) de **30 días** (se permiten 30 o 90 días).
- **Fuente primaria**: **ALB** (`AWS/ApplicationELB`):
  `(RequestCount - HTTPCode_Target_5XX_Count) / RequestCount`.
- **Fuente de cruce**: **Prometheus** (`http_requests_total`):
  `sum(rate(http_requests_total{status_code!~"5..",traffic_marker="user"}[5m])) / sum(rate(http_requests_total{traffic_marker="user"}[5m]))`.
- **Exclusión**: el tráfico `smoke`, `load` y `pentest` se excluye con
  `traffic_marker="user"` (misma convención que `cd-stage11-slo-error-budget`).
- El reporte incluye uptime %, downtime permitido/observado y si cumple el
  target.

## 4. Script y subcomandos

`scripts/ci/uptime-sla-reporting.mjs`:

- `verify [--config ...] [--now ISO] [--out]`: valida config, proveedor y ToS,
  tolerancia, heartbeat en el workflow, definición de uptime, docs,
  trazabilidad, pipeline mark, exclusión de agregadores y fixtures. Salida
  `kind: stage11-uptime-sla-reporting`. Exit 0 `PASS`, 1 `FAIL`, 2
  uso/lectura/escritura.
- `uptime --input <json> [--config ...] [--now ISO] [--out]`: calcula el
  reporte `kind: stage11-uptime-sla-report`.
- `watchdog --input <json> [--config ...] [--now ISO] [--out]`: evalúa el
  heartbeat (`UP`/`LATE`/`DOWN`) y emite `alert: true` si la corrida se perdió
  más allá de la tolerancia. Salida `kind: stage11-uptime-watchdog-evaluation`.
  Nota: el ping se envía con `if: always()` (detecta corrida perdida); un ping
  recibido no implica que el smoke haya pasado.

## 5. Validación local (task 2.3)

Fixtures:

- `config/uptime-sla-reporting.sample-traffic.json`: 1.012.000 requests
  totales, 1.500 malos, 12.000 marcados (1.000 malos) excluidos → 1.000.000
  requests reales con 500 malos = **99.95%** (`MEETS_TARGET`).
- `config/uptime-sla-reporting.sample-watchdog.json`: último ping
  `2026-12-20T12:00:00Z`; evaluado con `--now 2026-12-21T12:00:00Z` (24 h sin
  ping > 21 h) → `DOWN`, `alert: true`.

Comandos locales:

```bash
node scripts/ci/uptime-sla-reporting.mjs verify \
  --config config/uptime-sla-reporting.json \
  --now 2026-12-21T12:00:00Z \
  --out stage11-reports/uptime-sla-reporting.json
node scripts/ci/uptime-sla-reporting.mjs uptime \
  --config config/uptime-sla-reporting.json \
  --input config/uptime-sla-reporting.sample-traffic.json \
  --now 2026-12-21T12:00:00Z \
  --out stage11-reports/uptime-sla-report.json
node scripts/ci/uptime-sla-reporting.mjs watchdog \
  --config config/uptime-sla-reporting.json \
  --input config/uptime-sla-reporting.sample-watchdog.json \
  --now 2026-12-21T12:00:00Z \
  --out stage11-reports/uptime-watchdog.json
```

**No se ejecutó** la alerta real en staging ni un ping real a Healthchecks.io:
la cuenta/check y el secret están pendientes (`pending-external-account`,
**unverified**). La validación local usa fixtures.

## 6. Pruebas

`scripts/ci/uptime-sla-reporting.test.mjs`: config y proveedor (Healthchecks.io
Hobbyist, ToS, tolerancia > retraso, UptimeRobot sin heartbeat); uptime desde
tráfico real (99.95% PASS, exclusión de marcados, bajo target, ventana y
contadores inválidos); watchdog (DOWN con alerta, LATE, UP, ping futuro, cron
inválido); `verify` sobre el repo real y fallos cerrados; CLI (exit 0/1/2);
workflow, doc y marca `cd-stage11-uptime-sla-reporting [ADVISORY] (exists)` en
el pipeline.
