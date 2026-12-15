# Change: cd-stage6-runtime-activation

## Why

Los 16 changes del Stage 6 (Deploy Staging) tienen su parte "en repo" implementada y verificada (workflows, scripts, docs, tests). Sin embargo, cada uno dejó tareas **bloqueadas por factores externos** (provisión AWS, Sentry account, IAM trust policy, environments GitHub, ruleset binding, E2E runtime) que no pueden ejecutarse desde el repositorio. Estas tareas pendientes impiden archivar los changes originales aunque su trabajo de código esté completo.

Este change agrupa TODAS las tareas pendientes de runtime/externo en un único contenedor, permitiendo que los 16 changes Stage 6 se archiven limpiamente. El trabajo real (provisión, habilitación, verificación E2E) se ejecutará cuando exista el sustrato AWS/Sentry.

## What Changes

- Consolidar en un único change todas las tareas pendientes de runtime/externo de los 16 changes Stage 6.
- Cada tarea pendiente se referencia por su change de origen y su número original (trazabilidad).
- Las tareas se agrupan por categoría: AWS provisioning, GitHub environments, IAM/OIDC, Sentry, ruleset binding, runtime E2E.

## Non-Goals

- No reimplementar nada en repo (todo ya está implementado en los changes originales).
- No crear código nuevo.

## skip_specs

`skip_specs: true` — este change es puramente operativo (activación runtime), no añade capability.

## Impact

- Affected specs: none (operational activation).
- Esfuerzo: **L** (large, pero puramente operativo).
- Bloqueante para: ninguno (es el último eslabón del Stage 6).

## Risks

- Las tareas externas pueden tardar semanas/meses (dependen de provisión AWS/Sentry).
- Si se decide no provisionar AWS, este change se archiva como no-op (con las tareas restantes documentadas).

## Decisions

- **Agrupación**: un solo change para todas las tareas pendientes, en vez de 16 changes con tareas abiertas.
- **Trazabilidad**: cada tarea referencia el change y número original.

## Blocking from day 1

- Ninguno bloqueante para archivar (las tareas son operativas/externas).
