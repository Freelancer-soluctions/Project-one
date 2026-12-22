# Runbook — Alerta burn-rate (SLO / error budget)

Alerta MONITORING: `burn-rate` (error budget). Severidad por defecto: **SEV2**
(escalar a SEV1 si la caída es total o hay pérdida de datos).

## Situación

CloudWatch/observabilidad reporta que el burn-rate del SLO supera el umbral
(multiventana: ventana rápida y ventana lenta). El error budget se está
agotando más rápido de lo permitido y la disponibilidad objetivo está en
riesgo. Aplica el runbook de incident response y asigna SEV1–SEV4 según
`docs/ci-cd/stage11-incident-response-alerting.md`.

## Primer paso

1. Confirmar la alerta y abrir el incidente; asignar Incident Commander (IC).
2. Revisar dashboards de SLO (extremos HTTP, latencia, saturación, errores
   estructurales) y logs recientes de staging/producción.
3. Identificar si el cambio coincide con un deploy reciente. Si es así,
   considerar rollback (runbook de release) o kill-switch de feature flag.
4. Comunicar el estado inicial a Comunicaciones; fijar cadencia de updates
   según la severidad (SEV1 30 min, SEV2 60 min).

## Siguiente paso

- Mitigar la causa: escalar capacidad, corregir la dependencia degradada,
  desactivar el flag responsable o revertir el despliegue.
- Confirmar que el burn-rate vuelve al umbral y que no hay nuevas alertas
  `burn-rate` durante la ventana de recuperación.
- Registrar la línea de tiempo y abrir postmortem si la severidad lo exige
  (SEV1/SEV2).

## Escalado

- Nivel 1: primary on-call (5 min, SMS/push/email).
- Nivel 2: secondary on-call (10 min, SMS/phone/email).
- Nivel 3: engineering manager (15 min, SMS/email).
- Si hay pérdida de datos o caída total, escalar a SEV1 y notificar a
  Comunicaciones y al responsable de seguridad/privacidad.
