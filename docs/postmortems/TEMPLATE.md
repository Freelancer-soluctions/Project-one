# Postmortem — Plantilla blameless

Plantilla obligatoria para postmortems de Stage 11 (`cd-stage11-postmortem-process`).
El proceso es **blameless**: busca aprendizaje y acciones, no culpables.

## Reglas del proceso

- **Triggers**: se abre un postmortem cuando se cumple al menos un trigger SRE
  (downtime/degradacion sobre umbral, data loss, on-call intervention, resolution
  time sobre umbral, monitoring failure). Los umbrales por servicio
  (`api`, `web`, `database`) estan en `config/postmortem-process.json`.
- **Cualquiera puede pedirlo**: cualquier persona puede solicitar un postmortem,
  sin justificacion obligatoria.
- **Sin PII**: no incluir datos que identifiquen usuarios (nombres, emails,
  telefonos, direcciones ni IDs de usuario). Usar IDs de incidente y roles.
  El validador (`scripts/ci/postmortem-process.mjs`) aplica chequeo heurístico
  (keys + email); el revisor debe confirmar manualmente que no haya PII en texto libre.
- **Review gate**: el `engineering-manager` revisa el borrador en <= 5 dias y el
  postmortem no se cierra sin revision. El cierre es en <= 10 dias.
- **Acciones**: toda accion correctiva tiene `owner`, fecha limite y criterio
  medible.

## Datos del incidente

- **Postmortem ID**:
- **Incident ID**:
- **Titulo**:
- **Severidad**: (SEV1–SEV4)
- **Servicios**: (`api`, `web`, `database`)
- **Triggers**: (IDs de `config/postmortem-process.json`)
- **Solicitado por**: (rol, sin PII)
- **Abierto en**:

## Impacto

Describe a quien afecto, por cuanto tiempo, que funciones se degradaron o
fallaron y si hubo perdida de datos. Sin PII.

## Línea de tiempo

Tabla o lista en orden cronologico (UTC) desde la causa hasta el cierre.

| Hora (UTC) | Evento |
| ---------- | ------ |
|            |        |

## Causa raíz

Explica la causa tecnica y de proceso. Sin culpa.

## 5 porqués

1. ¿Por que?
2. ¿Por que?
3. ¿Por que?
4. ¿Por que?
5. ¿Por que?

## Qué retrasó la detección y la recuperación

- **Deteccion**:
- **Recuperacion**:

## Acciones correctivas

| ID  | Accion | Owner | Fecha limite | Criterio medible |
| --- | ------ | ----- | ------------ | ---------------- |
|     |        |       |              |                  |

## Revision y cierre

- **Review requerido**: si
- **Reviewer**: (`engineering-manager`)
- **Revisado en**:
- **Cerrado en**:
- **Datos personales incluidos**: no
