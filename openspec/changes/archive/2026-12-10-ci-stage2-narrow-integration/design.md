## Contexto

Este change añade la capa de **integración estrecha (source-level)** al Stage 2 (Pre-Build — Validate) del pipeline,
siguiendo la excepción acotada de Fowler (_Practical Test Pyramid_) y AWS Prescriptive Guidance. No toca los integration
tests amplios del Stage 4 ni las cajas SECURITY/QUALITY del Stage 4.

## Decisiones

### D1 — Ubicación: Stage 2 (Pre-Build), no Stage 4

- **Decisión:** la integración estrecha corre en Stage 2, en paralelo con los unit tests, con `fail-fast`.
- **Racional:** Fowler: _"narrowly-scoped and fast-running integration tests in the same stage as your unit tests —
  simply because they give you faster feedback"_. AWS: "1. Unit tests, 2. Code build, 4. Integration tests" permite el
  subconjunto estrecho antes del build.
- **Trade-off:** más jobs en Stage 2 (costo de runner), pero feedback en segundos/minutos vs minutos del Stage 4.

### D2 — Config Vitest dedicada (no tocar la compartida)

- **Decisión:** crear `apps/server/vitest.narrow.config.ts` que extiende la config base vía `mergeConfig`, registrando
  `globalSetup`/`globalTeardown` de Testcontainers solo para corridas estrechas.
- **Racional:** evitar forzar Docker en unit/coverage/changed/regression/prepush y ralentizar el job `test-unit-server`
  (patrón ya usado en `ci-floci-testcontainers`).
- **Trade-off:** una config más que mantener.

### D3 — Regla de decisión (3 condiciones)

- **Decisión:** una prueba es "estrecha" solo si (a) no necesita el artifact compilado, (b) es rápida (< ~1–2 min) y
  (c) prueba un único punto de integración. Si alguna falla → Stage 4.
- **Racional:** evita que tests lentos o amplios colapsen el Stage 2 y degraden el feedback del PR.
- **Trade-off:** requiere revisión de PR para clasificar correctamente.

### D4 — Paridad de versión (no "contra la imagen de prod")

- **Decisión:** pinear la imagen Testcontainers a la versión de la dependencia real de prod (p.ej. `postgres:16-alpine`
  por tag o digest). No afirmar "contra la imagen de producción".
- **Racional:** la guía §23.4 exige que el Stage 4 pruebe el artifact del Stage 3 sin rebuild solo para la capa
  negra/E2E; la integración estrecha no depende del build, solo de la versión de la dependencia.

### D5 — Convención de naming

- **Decisión:** sufijo `.narrow.integration.test.ts` (o directorio `__tests__/narrow/`) para distinguir de los
  integration tests amplios del Stage 4.
- **Racional:** evita confusión y permite filtrar por config.

### D6 — Limpieza y prerequisitos

- **Decisión:** `afterAll` derriba el contenedor; fallo claro si Docker no está disponible (nunca skip silencioso).
- **Racional:** evita estado residual y CI verde falso.

## Migración / Rollback

- No hay cambios de BD ni de API. Rollback = revertir el commit (sin migraciones).
- Si un test estrecho resulta lento o inestable, se reclasifica a Stage 4 (post-build) sin tocar el código de app.

## Threat model

- No toca auth ni datos sensibles. Solo tooling de testing. Sin cambios de seguridad.
