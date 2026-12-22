# Postmortem — PM-2026-12-01

Postmortem de ejemplo (task 2.3) que usa la plantilla
`docs/postmortems/TEMPLATE.md`. El registro validable esta en
`config/postmortem-process.sample-incident.json`.

## Datos del incidente

- **Postmortem ID**: PM-2026-12-01
- **Incident ID**: INC-2026-12-01
- **Titulo**: Latencia p95 elevada en la API tras un despliegue
- **Severidad**: SEV2
- **Servicios**: `api`
- **Triggers**: `downtime-degradation`, `resolution-time`
- **Solicitado por**: support-agent
- **Abierto en**: 2026-12-18T15:00:00Z

## Impacto

La API supero el umbral de p95 (500 ms) durante 25 minutos. Afecto a usuarios de
creacion de pedidos; no hubo perdida de datos.

## Línea de tiempo

| Hora (UTC)       | Evento                                                |
| ---------------- | ----------------------------------------------------- |
| 2026-12-18T14:35 | Despliegue de la version nueva de la API.             |
| 2026-12-18T14:40 | La latencia p95 supera 500 ms y se dispara la alerta. |
| 2026-12-18T14:55 | On-call confirma el incidente y aplica rollback.      |
| 2026-12-18T15:05 | Latencia estable; se cierra el incidente.             |

## Causa raíz

Una consulta nueva sin indice en la tabla de pedidos aumento la latencia bajo
carga.

## 5 porqués

1. La API estuvo lenta porque una consulta nueva hacia un scan completo de la
   tabla.
2. La consulta no tenia indice porque la migracion no se reviso en el plan de
   base de datos.
3. El revisor no detecto el scan porque no habia una prueba de latencia para esa
   consulta.
4. La prueba no existia porque el checklist de revision de migraciones no incluye
   planes de consulta.
5. El checklist no estaba actualizado porque no tenia un owner de mantenimiento.

## Qué retrasó la detección y la recuperación

- **Deteccion**: la alerta de p95 tardo 5 minutos porque la ventana de
  evaluacion es de 15 minutos.
- **Recuperacion**: el rollback tardo 5 minutos por falta de un paso documentado
  para revertir la migracion.

## Acciones correctivas

| ID   | Accion                                              | Owner               | Fecha limite | Criterio medible                                                               |
| ---- | --------------------------------------------------- | ------------------- | ------------ | ------------------------------------------------------------------------------ |
| AI-1 | Agregar indice a la tabla de pedidos.               | platform-team       | 2026-12-28   | El plan de consulta usa index scan y p95 < 500 ms en dos despliegues seguidos. |
| AI-2 | Incluir planes de consulta en checklist migraciones | engineering-manager | 2026-12-31   | El checklist tiene el campo de plan de consulta y se aplica en toda migracion. |

## Revision y cierre

- **Review requerido**: si
- **Reviewer**: engineering-manager
- **Revisado en**: 2026-12-19T16:00:00Z
- **Cerrado en**: 2026-12-19T17:00:00Z
- **Datos personales incluidos**: no
