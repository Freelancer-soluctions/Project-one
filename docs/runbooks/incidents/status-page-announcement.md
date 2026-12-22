# Runbook — Anuncio de incidente en la status page

Integración con incident response (`cd-stage11-incident-response-alerting`,
`config/incident-response-alerting.json`). La status page self-host (Uptime
Kuma, MIT) comunica el estado de los componentes a los suscriptores.

## Cuándo anunciar

- Al declarar un incidente (`SEV1`–`SEV4`), el Incident Commander asigna el rol
  de **Comunicaciones**, que publica el anuncio en la status page.
- Estados permitidos del anuncio: `investigating`, `identified`, `monitoring`,
  `resolved`.
- Cadencia de actualizaciones según `config/status-page.json`:
  `SEV1` 30 min, `SEV2` 60 min, `SEV3` 120 min, `SEV4` 480 min.
- Componentes por severidad (por defecto): `SEV1` → api/web/database,
  `SEV2` → api/database, `SEV3` → api, `SEV4` → sin componente específico.

## Primer paso

1. Confirmar severidad y componentes con el Incident Commander.
2. Crear el anuncio en la status page con título y mensaje claros. **Sin PII**:
   no incluir nombres, emails, teléfonos, direcciones ni IDs de usuario.
3. Notificar a los suscriptores (email con doble opt-in + webhook). El webhook
   de incident response usa `STATUS_PAGE_INCIDENT_WEBHOOK_URL` y token Bearer
   desde `STATUS_PAGE_INCIDENT_WEBHOOK_TOKEN` (secretos del entorno).
4. Para generar el payload del anuncio:

   ```bash
   node scripts/ci/status-page.mjs announce \
     --incident config/status-page.incident-sample.json \
     --out stage11-reports/status-page-announcement.json
   ```

## Siguiente paso

- Publicar actualizaciones en cada estado (`identified` → `monitoring` →
  `resolved`) respetando la cadencia de la severidad.
- Al resolver, publicar el anuncio `resolved` y notificar a suscriptores.
- Si el incidente es `SEV1`/`SEV2` o consume >20% del error budget, abrir
  postmortem según `cd-stage11-postmortem-process`.

## Escalado

- Nivel 1: primary on-call (5 min).
- Nivel 2: secondary on-call (10 min).
- Nivel 3: engineering manager (15 min).
- Si la status page no es accesible, comunicar por el canal alternativo de
  incident response (email/push/Slack) y registrar la incidencia de la propia
  status page.
