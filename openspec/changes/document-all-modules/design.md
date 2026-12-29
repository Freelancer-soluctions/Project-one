# Design

## Context

Ver `proposal.md` — Why. El proyecto es un monorepo ERP (React 18 + Vite | Express 4 + Prisma + PostgreSQL) con 27 módulos en server y 26 en client (30 únicos). Ya existe una plantilla validada: `docs/modules/news.md` (actualizada 2026-12-28) con 17 secciones. Cada módulo server tiene la misma estructura de capas (routes → controller → service → dao → schemas) y cada módulo client sigue el patrón RTK Query + página + componentes + utils.

## Goals / Non-Goals (design-level)

- **Goals**: producir una documentación de estado real, consistente y comparable entre módulos, con hallazgos accionables (bugs, deuda, invariantes).
- **Non-Goals**: no implementar fixes, no cambiar código, no agregar tests.

## Decisions

### D-1: Plantilla única basada en `news.md`

**Decisión**: usar `docs/modules/news.md` como plantilla canónica (17 secciones: metadatos, intro, contexto, restricciones, stack, arquitectura, building blocks server/client, modelo de datos, contratos API, validación, seguridad, bugs/deuda, cobertura, seguridad/permisos, glosario, apéndices).

**Alternativas**: plantilla nueva más corta (descartada: pierde comparabilidad); reusar arc42 genérico (descartado: menos específico al stack).

### D-2: Análisis por subagente @reviewer (uno por módulo)

**Decisión**: delegar el análisis profundo a @reviewer con el mismo prompt-estructura usado para news, incluyendo files del módulo + supporting. El main agent escribe el doc final a partir del informe.

**Alternativas**: análisis manual por el main agent (descartado: consume más contexto y es menos independiente); script automatizado (descartado: no detecta bugs lógicos).

### D-3: Sub-batches de 3-4 módulos por sesión

**Decisión**: ejecutar en sub-batches de 3-4 módulos (ver tasks.md) para controlar tokens y permitir revisión intermedia. Batches con más de 5 módulos se subdividen (3a/3b, etc.).

**Alternativas**: un solo batch de 29 (descartado: excede contexto y no permite corrección).

### D-4: `skip_specs: true`

**Decisión**: marcar el change como `skip_specs: true` porque no cambia requisitos de comportamiento (solo documentación).

### D-5: Documento por módulo + INDEX

**Decisión**: `docs/modules/<modulo>.md` por módulo + `docs/modules/INDEX.md` con inventario y estado. Módulos sin doc existente se crean; los existentes se sobrescriben con la versión actualizada.

### D-6: Checklist de análisis por módulo

Cada módulo se analiza con esta checklist (derivada de news). Secciones no aplicables se marcan explícitamente `No aplica` en lugar de omitirse, para preservar comparabilidad entre documentos.

1. Metadatos (estado real, paths, base URL)
2. Introducción y objetivos (propósito, features)
3. Contexto y alcance (diagrama, in/out of scope)
4. Restricciones
5. Stack
6. Arquitectura (estructura de carpetas)
7. Building blocks server (router, controller, service, dao, types, schemas) — `No aplica` en módulos client-only
8. Building blocks client (RTK Query, página, componentes, utils) — `No aplica` en módulos server-only
9. Modelo de datos (Prisma) — `No aplica` en módulos client-only
10. Contratos API (endpoints, bodies, responses) — `No aplica` en módulos client-only
11. Validación (Joi + Zod, mismatches) — `No aplica` en módulos client-only
12. Seguridad (limpio + hallazgos OWASP)
13. Bugs y deuda (CRITICAL/HIGH/MEDIUM/LOW/NIT + invariantes)
14. Cobertura y tests
15. Seguridad y permisos (detalle RBAC) — `No aplica` en módulos sin RBAC propio
16. Glosario
17. Apéndices (LOC, middleware, referencias)

**Casos especiales a resolver durante el análisis:**

- `clientOrder` y `providerOrder`: INDEX.md afirma "no hay módulo backend", pero `apps/server/src/modules/clientOrder` y `providerOrder` existen. Las tasks 3.3/3.6 deben verificar el mount en `routes/v1/index.ts` y corregir INDEX.md en la task 6.1.
- Módulos client-only (`home`, `employeeCatalogs`, `settingsProductCategories`): omitir secciones 7/9/10/11 marcándolas `No aplica`.
- Módulos server-only (`security`, `departments`, `positions`, `orders`): omitir sección 8 marcándola `No aplica`.

## Risks / Trade-offs

- [DR-01] Análisis profundo por módulo consume ~15-25 min → mitigar con prompt estructurado y subagente.
- [DR-02] Documentación queda desactualizada → añadir fecha de revisión en cada doc; re-ejecutar tras cambios grandes.
- [DR-03] Módulos con estructura no estándar (auth, permission, security, home, employeeCatalogs) requieren adaptación de la plantilla → el subagente adapta secciones.

## Migration Plan

No aplica (sin cambios de código ni datos). Solo creación/actualización de archivos `.md`.

## Open Questions

Ninguna que bloquee la ejecución. Los módulos con estructura atípica se adaptan durante el análisis.
