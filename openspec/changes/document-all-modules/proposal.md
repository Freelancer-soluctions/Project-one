# Proposal

## Why

El módulo `news` se analizó end-to-end y se documentó en `docs/modules/news.md`, revelando que su documentación previa estaba desactualizada (referencias `.js`, estado "Released" incorrecto) y que el código real tiene 4 bloqueantes que impedían su uso. El resto de módulos (27 en server, 26 en client, 30 únicos) ya cuenta con 26 documentos en `docs/modules/` (7 del change superseded, resto de trabajos previos), pero con **4 familias de plantilla divergentes** (15/16/17/20 secciones, más 1 doc mal numerado: performanceEvaluation). Este change **supersede** a `2026-04-19-document-system-modules` (marcado `superseded` en su `.openspec.yaml` y con banner en sus artifacts): los 7 módulos completados por ese change (auth, permission, users, products, stock, inventoryMovement, sales) se regenerarán con la plantilla canónica de 17 secciones de `news.md`, y los 4 módulos sin doc previo (orders, departments, positions, employeeCatalogs) se documentarán por primera vez. Objetivo: estándar único, estado real, hallazgos accionables.

## What Changes

- Análisis profundo end-to-end (frontend → backend) de todos los módulos del proyecto.
- Creación/actualización de `docs/modules/<modulo>.md` (uno por módulo) con estado real, features, contratos API, modelo de datos, seguridad, bugs y deuda técnica.
- Creación de `docs/modules/INDEX.md` con el inventario de módulos y su estado.
- No se modifica código de producción ni comportamiento; solo documentación y (opcionalmente) tasks de seguimiento.

## Capabilities

### New Capabilities

Ninguna. Este change es puramente documental (`skip_specs: true`).

### Modified Capabilities

Ninguna. No cambian requisitos de comportamiento.

## Impact

- Archivos afectados: `docs/modules/*.md` (nuevos/actualizados), `docs/modules/INDEX.md`.
- Sin cambios en código, tests, migraciones ni APIs.
- Dependencias: acceso read-only al codebase completo (server + client + prisma).

## Non-goals

- No implementar fixes de los bugs encontrados (se harán en changes separados).
- No cambiar esquema de Prisma ni migraciones.
- No agregar tests (solo documentar su ausencia).
- No cubrir módulos externos ni integraciones (el proyecto no tiene).

## Riesgos

- R-01: Alcance grande (29 módulos: 25 con doc existente a regenerar, 4 nuevos) → mitigar con sub-batches de 3-4 por sesión.
- R-02: Análisis superficial si se acelera → mitigar con checklist por módulo (como news.md §1-§17).
- R-03: Documentación queda desactualizada si el código cambia → añadir fecha de revisión en cada doc.

## Dependencias

- `docs/application-context.md` (contexto del producto).
- `docs/modules/news.md` (plantilla de referencia).
- Acceso a `apps/server/src/modules/`, `apps/client/src/modules/`, `prisma/schema.prisma`, `prisma/seed.ts`.
