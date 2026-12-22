# Runbook — Alerta uptime (disponibilidad)

Alerta MONITORING: `uptime` (disponibilidad / health check / synthetic).
Severidad por defecto: **SEV1** (caída del servicio).

## Situación

La sonda de uptime o las alarmas de salud del ALB detectan que el servicio no
responde (5xx, timeout, `HealthyHostCount < 1` o fallo del smoke sintético).
Los usuarios pueden estar sin servicio; confirmar alcance y si afecta a todas
las rutas o a una parte.

## Primer paso

1. Declarar incidente y asignar Incident Commander (IC), Operaciones y
   Comunicaciones.
2. Verificar el estado real: `/health`, ALB target health, ECS
   `describe-services` (tasks running/desired), logs recientes y errores 5xx.
3. Si el fallo siguió a un deploy, ejecutar rollback al digest anterior o
   activar el kill-switch de feature flag (ver runbook de release/flag).
4. Si hay degradación de base de datos o dependencia externa, verificar
   conexiones/CPU/almacenamiento y aplicar mitigación (runbook de backup si hay
   pérdida de datos).
5. Publicar estado inicial en la status page (si existe) con Comunicaciones.

## Siguiente paso

- Restaurar el servicio (reinicio asistido, escalado, rollback) y confirmar
  salud estable en los health checks y en el smoke test.
- Verificar que no hay error budget crítico y que las alarmas `uptime` se
  resolvieron.
- Documentar línea de tiempo y acciones; abrir postmortem (SEV1 obligatorio).

## Escalado

- Nivel 1: primary on-call (5 min, SMS/push/email).
- Nivel 2: secondary on-call (10 min, SMS/phone/email).
- Nivel 3: engineering manager (15 min, SMS/email).
- Si la caída supera el SLO o hay pérdida de datos, escalar a SEV1 y notificar
  a stakeholders con la cadencia de 30 minutos.
