# Runbook — Alerta crash-loop (ECS task replacements)

Alerta MONITORING: `crash-loop` (reemplazos repetidos de tasks ECS).
Severidad por defecto: **SEV2** (escalar a SEV1 si hay caída total).

## Situación

La alerta de crash-loop (`stage11-crash-loop-alert`, umbral por defecto 3
reemplazos de tasks en 5 minutos) indica que ECS está reemplazando tasks
continuamente porque el contenedor no pasa el health check o muere al
arrancar. El servicio puede estar degradado o caído si no quedan tasks sanas.

## Primer paso

1. Declarar incidente y asignar Incident Commander (IC) y Operaciones.
2. Revisar ECS `describe-services` (runningCount vs desiredCount,
   deployments y eventos), logs del contenedor y el health check `/health`.
3. Si el crash-loop empezó tras un deploy, ejecutar rollback al digest
   anterior o desplegar la revisión previa de la task definition.
4. Si es un problema de configuración o dependencia externa, corregir la
   variable/secreto/conectividad y forzar un nuevo despliegue.
5. Si el servicio no tiene capacidad sana, aplicar la acción asistida de
   rollback o force-scale documentada en
   `docs/ci-cd/stage11-auto-remediation-ecs.md`.

## Siguiente paso

- Confirmar que `runningCount == desiredCount` y que no hay nuevos eventos de
  reemplazo durante 15 minutos.
- Verificar que la alerta `crash-loop` se resolvió y que las alarmas de uptime
  no se dispararon.
- Documentar la causa y las acciones; postmortem si es SEV1/SEV2.

## Escalado

- Nivel 1: primary on-call (5 min, SMS/push/email).
- Nivel 2: secondary on-call (10 min, SMS/phone/email).
- Nivel 3: engineering manager (15 min, SMS/email).
- Si el servicio queda sin tasks sanas, escalar a SEV1 y notificar a
  Comunicaciones.
