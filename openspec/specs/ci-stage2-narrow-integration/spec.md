# ci-stage2-narrow-integration Specification

## Purpose

Añade una capa de **integración estrecha (source-level)** al Stage 2 (Pre-Build — Validate) del pipeline: tests de un
único punto de integración (repositorios/DAOs contra PostgreSQL real vía Testcontainers) que corren sobre `src/` sin
compilar ni levantar la app, dando feedback temprano en el PR. Se apoya en el Stage 4 (integración amplia, post-build)
sin duplicar sus requisitos.

## Requirements

### Requirement: Subconjunto de integración estrecha en Stage 2

El pipeline SHALL ejecutar, en el Stage 2 (Pre-Build), un subconjunto de tests de integración estrecha que opere sobre
source code y no requiera el artifact compilado del Stage 3.

#### Scenario: Ejecución en Stage 2

- **WHEN** se ejecuta el Stage 2 (Pre-Build — Validate) en un PR o push a `main`
- **THEN** se ejecuta `test:integration:narrow` en paralelo con los unit tests
- **AND** el subconjunto corre sobre `src/` sin invocar `npm run build` ni usar la imagen del Stage 3
- **AND** si falla, aborta el pipeline antes del build (fail-fast)

#### Scenario: Separación de scripts

- **WHEN** un developer o CI ejecuta los tests
- **THEN** `test:integration:narrow` (Stage 2, estrecho, source-level) y `test:integration` (Stage 4, amplio, post-build)
  son scripts distintos y no se confunden
- **AND** la config compartida `vitest.config.*` NO se modifica (se usa `vitest.narrow.config.ts` dedicado)

### Requirement: Regla de decisión documentada

Una prueba SHALL considerarse "integración estrecha (Stage 2)" solo si cumple las tres condiciones: (a) no necesita el
artifact compilado, (b) es rápida (< ~1–2 min por suite) y (c) prueba un único punto de integración. Si alguna falla,
la prueba va al Stage 4.

#### Scenario: Clasificación correcta

- **WHEN** se añade un nuevo test de integración
- **THEN** se clasifica como "estrecho" solo si cumple (a), (b) y (c)
- **AND** en caso contrario se ubica en el Stage 4 (post-build, contra el artifact)

### Requirement: Paridad de versión con producción

La imagen de Testcontainers usada en los tests de integración estrecha SHALL pinearse a la versión de la dependencia real
usada en producción (p.ej. `postgres:16-alpine`), no a `latest`.

#### Scenario: Pin de versión

- **WHEN** se ejecuta un test de integración estrecha contra PostgreSQL
- **THEN** la imagen Testcontainers es la misma versión mayor/menor que la de producción (pin por tag o digest)
- **AND** no se afirma "contra la imagen de producción" (solo paridad de versión de dependencias)

### Requirement: Ejecución en CI

El subconjunto estrecho SHALL ejecutarse en el stage Pre-Build de CI sin service container adicional, usando Docker del
runner, con timeout acotado (`timeout-minutes: 10`) y aborto temprano vía el gate de build (N=1, sin matriz).

#### Scenario: CI corre el subconjunto estrecho

- **WHEN** el job de Pre-Build de `ci.yml` ejecuta la suite en un runner con Docker disponible
- **THEN** Testcontainers levanta el contenedor de la dependencia dentro del job
- **AND** el subconjunto estrecho pasa en CI
- **AND** si falla, aborta antes del build

### Requirement: Fallos de prerequisito con mensaje claro

La suite de integración estrecha SHALL fallar con un mensaje claro de prerequisito cuando Docker no esté disponible —
nunca omitir silenciosamente los tests (un skip silencioso produciría CI verde falso).

#### Scenario: Docker no disponible

- **WHEN** se ejecuta la suite y Docker no está disponible
- **THEN** los tests FALLAN con un mensaje claro de prerequisito
- **AND** los tests NO se omiten silenciosamente

### Requirement: Limpieza de contenedores

Cada test de integración estrecha SHALL derribar el contenedor de la dependencia en el teardown de `globalSetup`
(o `afterAll`/`afterEach`), sin estado residual entre tests ni entre corridas.

#### Scenario: Sin estado residual

- **WHEN** la suite termina (éxito o fallo)
- **THEN** no queda ningún contenedor de test corriendo en el host (`docker ps` limpio)

### Requirement: Convención de naming

Los tests de integración estrecha SHALL seguir una convención de naming distinguible de los integration tests amplios
(p.ej. sufijo `.narrow.integration.test.ts` o directorio `__tests__/narrow/`).

#### Scenario: Naming distinguible

- **WHEN** se añade un test de integración estrecha
- **THEN** su nombre/ruta lo distingue de los integration tests amplios del Stage 4
- **AND** la convención está documentada en `docs/quality/testing-architecture.md`
