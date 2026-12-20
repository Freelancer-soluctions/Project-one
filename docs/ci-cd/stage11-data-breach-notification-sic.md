# Stage 11 — Data Breach Notification (SIC/RNBD, Colombia)

Change `cd-stage11-data-breach-notification-sic`. **BLOCKING** (cumplimiento
si se procesan datos personales en Colombia). Runbook de reporte/cumplimiento:
sin gate de merge, sin job en `deploy.yml`, excluido de
`stage11-monitoring` / `stage11-complete`. El veredicto BLOCKING se aplica por
la checklist de release-readiness + sign-off de cumplimiento.

## Runbook

El runbook completo está en
[`docs/security/data-breach-notification-runbook.md`](../security/data-breach-notification-runbook.md):

1. Plazo de **15 días hábiles** desde detección + aviso al equipo responsable
   (`clockStartAt = max(detectedAt, notifiedResponsibleAt)`), saltando fines de
   semana y festivos de Colombia (task 1.1).
2. **Responsable** (controller) y **Encargado** (processor) reportan por
   separado, no sustitutivo (task 1.2).
3. Vía **RNBD** si está registrado; si no, **formulario SIC** (task 1.3).
4. **Jurisdicción**: Colombia por defecto (ADR-001); otra jurisdicción exige
   `localDpaMapping` y mapeo al DPA local (tabla CO/EU/US/otra) (task 1.4).
5. **Titulares**: decisión caso a caso (`notify|not_notify|pending`) con
   razonamiento documentado; sin plazo legal general (task 1.5).
6. Revisión con counsel: **pendiente** (task 2.3 sin marcar).

## Configuración y script

- `config/breach-notification.json`: jurisdicción default `CO`, 15 días
  hábiles, mapeos EU (GDPR 72 h) y US (estado por estado), festivos CO
  2026–2027, nota de verificación con counsel.
- `config/breach-notification.sample-record.json`: registro de ejemplo para
  validar el script (no es un incidente real).
- `scripts/ci/breach-notification.mjs`:
  - `deadline --detected-at <ISO> [--notified-at <ISO>] [--jurisdiction CO] [--config ...] [--out ...]`:
    calcula `clockStartAt`, `deadlineAt`, `deadlineBusinessDays`/`deadlineHours`
    y `holidaysSkipped`; salida `kind: stage11-breach-notification-deadline`.
    Exit 0, o 2 uso/errores.
  - `validate --record <json> [--now ISO] [--config ...] [--out ...]`:
    valida `incidentId`, jurisdicción/mapeo, fechas, plazo (reporte dentro de
    15 días hábiles o vencido), roles independientes (`reports: true`),
    ruta RNBD/SIC coherente con `rnbdRegistered`, y `dataSubjectNotification`
    (decisión + razonamiento). Salida `kind: stage11-breach-notification-sic`,
    `verdict` (`PASS|FAIL`), `checks` (`jurisdiction`, `deadline`, `roles`,
    `route`, `dataSubject`), `clockStartAt`, `deadlineAt`, `roleReports`,
    `errors`. Exit 0 `PASS`, 1 `FAIL`, 2 uso/lectura/escritura.
- Exporta: `validateConfig`, `addBusinessDays`, `addHours`, `computeDeadline`,
  `validateBreachRecord`; constantes `REPORT_KIND`, `DEADLINE_KIND`,
  `DEFAULT_CONFIG_PATH`, `DEFAULT_OUT_PATH`, `DEFAULT_JURISDICTION`,
  `DATA_SUBJECT_DECISIONS`, `REPORT_ROUTES`.

## Pruebas

`scripts/ci/breach-notification.test.mjs`: config y mapeos EU/US; festivos y
cálculo de 15 días hábiles (ej. 2026-01-05 → 2026-01-27; inicio en sábado);
reloj desde detección + aviso; conteo de festivos saltados; EU 72 h; US/otra
sin plazo; fechas inválidas/futuras; registro de ejemplo PASS con plazo
2026-12-23; default CO; Responsable y Encargado independientes; reportes
pendientes antes del plazo y vencidos después; reporte tarde/temprano/futuro;
ruta RNBD/SIC y combinaciones inválidas; decisión caso a caso y razonamiento;
mapeo EU/US/otra con `localDpaMapping`; campos inválidos; CLI `deadline` y
`validate` (PASS/FAIL/exit 2); docs; marca `(exists)` en `§23.3` y ausencia en
`deploy.yml`.

## Estado

- Tasks 1.1–1.5, 2.1 y 2.2 completadas. **Task 2.3 (revisión con counsel)
  pendiente**: no se puede completar en este entorno; el runbook no es
  asesoría legal.
- Validación local con config/registro de ejemplo; sin revisión legal ni
  registro real ante SIC/RNBD.
