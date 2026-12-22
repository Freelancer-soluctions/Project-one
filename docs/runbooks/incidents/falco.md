# Runbook — Alerta Falco (runtime security)

Alerta MONITORING: `falco` (runtime security). Severidad por defecto: **SEV1**
(actividad maliciosa o compromiso potencial).

## Situación

Falco emite una alerta de runtime sobre comportamiento anómalo en un
contenedor o host (shell inesperada, escritura en zona sensible, escalada de
privilegios, comunicación saliente no permitida). Existe riesgo de seguridad
o de cumplimiento; trátese como incidente de seguridad hasta descartarlo.

## Primer paso

1. Declarar el incidente y asignar Incident Commander (IC) y Operaciones.
2. Preservar evidencia: logs de Falco, logs del contenedor y del nodo
   (CloudWatch Logs), identidad/task ARN afectado y hora exacta.
3. Aislar el recurso comprometido según el runbook de seguridad: detener la
   task, desregistrar temporalmente el target del ALB o aplicar kill-switch
   del feature flag si la ruta está afectada.
4. Evaluar si hay acceso a datos personales o credenciales; si existe
   sospecha de brecha, activar `docs/security/data-breach-notification-runbook.md`
   y notificar al responsable de seguridad.

## Siguiente paso

- Analizar la causa raíz (imagen, dependencia, credencial expuesta, escape de
  contenedor) y rotar credenciales afectadas.
- Corregir o redesplegar con la imagen limpia; verificar que Falco no vuelve a
  disparar la misma regla.
- Documentar línea de tiempo, acciones y evidencias; postmortem obligatorio
  (SEV1).

## Escalado

- Nivel 1: primary on-call (5 min, SMS/push/email).
- Nivel 2: secondary on-call (10 min, SMS/phone/email).
- Nivel 3: engineering manager y security lead (15 min, SMS/email).
- Si hay brecha de datos, escalar a SEV1 y notificar de inmediato al oficial de
  cumplimiento/seguridad.
