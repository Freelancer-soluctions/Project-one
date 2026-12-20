# Runbook — Notificación de brechas de datos personales (SIC/RNBD, Colombia)

Change `cd-stage11-data-breach-notification-sic`. **BLOCKING** (cumplimiento)
cuando project-one procesa datos personales en Colombia. Es un runbook de
reporte y cumplimiento: **no** es gate de merge, no tiene job en `deploy.yml` y
queda excluido de `stage11-monitoring` / `stage11-complete`. El veredicto
BLOCKING se aplica por la checklist de release-readiness + sign-off de
cumplimiento (ver design).

> **No es asesoría legal.** Confirmar jurisdicción, obligación de registrar en
> RNBD y fechas festivas con counsel (task 2.3 pendiente).

## 1. Jurisdicción (task 1.4)

- **ADR-001**: Colombia es la jurisdicción por defecto. Autoridad:
  Superintendencia de Industria y Comercio (SIC). Marco: Ley 1581 de 2012;
  Circular Única de la SIC, título V, capítulo 2; RNBD (Registro Nacional de
  Bases de Datos).
- Si la jurisdicción **no** es Colombia, el runbook exige mapear la obligación
  a la autoridad local (DPA) y documentar `localDpaMapping` en el registro.
  Mapeo de referencia en `config/breach-notification.json`:

| Jurisdicción   | Autoridad                    | Marco                                   | Plazo / mapeo                                                                                                | Confirmar     |
| -------------- | ---------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------- |
| `CO` (default) | SIC                          | Ley 1581/2012; Circular Única V-2; RNBD | 15 días hábiles desde detección + aviso al equipo responsable; Responsable y Encargado reportan por separado | counsel       |
| `EU`           | DPA competente               | GDPR                                    | 72 horas a la autoridad de control (Art. 33); titulares sin demora injustificada si hay alto riesgo          | counsel local |
| `US`           | Fiscalías/agencias estatales | State breach laws                       | Sin plazo federal uniforme; mapear estado por estado y documentar `localDpaMapping`                          | counsel local |
| Otra           | DPA local                    | Ley local                               | Obligatorio `localDpaMapping` no vacío en el registro; sin plazo integrado                                   | counsel local |

## 2. Plazo de 15 días hábiles (task 1.1)

- El **reloj de 15 días hábiles** empieza con la **detección + aviso al equipo
  responsable** (`detectedAt` + `notifiedResponsibleAt`). El script usa el
  **mayor** de ambos instantes como `clockStartAt`.
- Se cuentan días hábiles: lunes a viernes, sin festivos de Colombia. El día
  siguiente al inicio cuenta como primer día hábil; se conserva la hora UTC.
  Festivos 2026–2027 en `config/breach-notification.json`
  (`holidays.CO`); **verificar con counsel** y actualizar cada año.
- Ejemplo: aviso el 2026-12-01 11:00 UTC → plazo **2026-12-23 11:00 UTC**
  (se salta el festivo del 8 de diciembre).
- El plazo aplica a Responsable y Encargado por igual; cada uno reporta su
  propio reporte dentro del mismo plazo de 15 días hábiles.

## 3. Roles: Responsable vs Encargado (task 1.2)

- **ADR-002**: Responsable (controller) y Encargado (processor) reportan
  **por separado** e **independientemente** (no sustitutivo): el reporte de uno
  no reemplaza el del otro.
- Responsable: decide sobre la base de datos, reporta a la SIC por RNBD o
  formulario SIC, y notifica a los titulares si aplica.
- Encargado: reporta su propio incidente a la SIC cuando corresponde y avisa
  al Responsable; no sustituye el reporte del Responsable.
- El registro exige `roles.controller.reports = true` y
  `roles.processor.reports = true`, cada uno con su `reportedAt` (o pendiente
  antes del plazo).

## 4. Vía de reporte: RNBD vs formulario SIC (task 1.3)

- Si el Responsable está **registrado en RNBD** (`rnbdRegistered: true`) →
  reportar por la vía **RNBD** (`route: "rnbd"`).
- Si **no** está registrado en RNBD (`rnbdRegistered: false`) → reportar por
  el **formulario en línea de la SIC** (`route: "sic_form"`).
- El script rechaza combinaciones incoherentes (`rnbd` sin registro,
  `sic_form` con registro, ruta desconocida).
- **Pregunta abierta (design)**: confirmar con counsel si project-one tiene
  obligación de registrarse en RNBD.

## 5. Notificación a titulares: caso a caso (task 1.5)

- No hay plazo legal general en Colombia para notificar a los titulares; la
  decisión se evalúa **caso a caso** (`dataSubjectNotification.decision`:
  `notify`, `not_notify` o `pending`).
- Documentar siempre el **razonamiento** (`reasoning` no vacío): datos
  afectados, riesgo para los titulares, medidas de mitigación, decisión y
  fechas (`decidedAt`, `notifiedAt` si se notifica). En jurisdicciones como
  GDPR aplicar el mapeo local (sin demora injustificada si hay alto riesgo).

## 6. Procedimiento operativo

1. **Detectar y contener** el incidente (coordinar con incident response).
2. **Avisar al equipo responsable** (`notifiedResponsibleAt`): arranca el reloj
   de 15 días hábiles. Registrar `detectedAt` y `notifiedResponsibleAt`.
3. **Asignar roles**: confirmar Responsable y Encargado; ambos reportan por
   separado.
4. **Elegir la vía**: RNBD si está registrado; si no, formulario SIC.
5. **Evaluar notificación a titulares caso a caso** y documentar decisión y
   razonamiento.
6. **Reportar** dentro de 15 días hábiles y guardar evidencia (reporte,
   acuses, fechas). El script valida el registro y genera evidencia.
7. **Cerrar** con revisión legal y lecciones aprendidas.

## 7. Automatización y evidencia

- Configuración: `config/breach-notification.json` (jurisdicción default,
  plazo de 15 días hábiles, mapeos EU/US, festivos CO 2026–2027).
- Registro de ejemplo: `config/breach-notification.sample-record.json` (no es
  un incidente real; reemplazar con datos reales).
- Script `scripts/ci/breach-notification.mjs`:
  - `deadline --detected-at <ISO> [--notified-at <ISO>] [--jurisdiction CO] [--out]`:
    calcula `clockStartAt` (mayor de detección y aviso) y `deadlineAt`
    (15 días hábiles en CO; 72 h en EU; `N/A` con mapeo en US/otra).
  - `validate --record <json> [--now ISO] [--out]`: valida jurisdicción,
    plazo, roles independientes, ruta RNBD/SIC y notificación a titulares;
    escribe el reporte de evidencia (`kind: stage11-breach-notification-sic`).
    Exit 0 `PASS`, 1 `FAIL`, 2 uso/lectura/escritura.
- Sin workflow ni job en `deploy.yml`: cumplimiento se revisa en la checklist
  de release-readiness + sign-off de cumplimiento; fuera del agregador.

## 8. Estado de revisión legal (task 2.3)

- **Pendiente**: revisión con counsel del plazo, festivos, roles, ruta RNBD y
  mapeo de otras jurisdicciones. Hasta completarla, el runbook es la guía
  operativa y **no** asesoría legal.
