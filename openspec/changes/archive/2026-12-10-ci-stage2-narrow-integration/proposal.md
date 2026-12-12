## Why

La guía `docs/ci-cd/ci-cd-pipeline-empresarial.md` (§23.3, Stage 4 — POST-BUILD INTEGRATE) exige que la capa de integración
amplia (server + client + BD, E2E efímero, Schemathesis, Pact, visual regression, a11y) corra **después del build**, contra
el artifact del Stage 3. Pero Fowler (_Practical Test Pyramid_, §"Putting Tests Into Your Deployment Pipeline") y AWS
Prescriptive Guidance permiten una excepción acotada: **integración estrecha y rápida** (un solo punto de integración,
p.ej. un repositorio/DAO contra una BD real) puede correr **antes del build**, en el mismo stage que los unit tests,
porque opera sobre source code y no necesita el artifact compilado. Esa excepción **no está implementada** en el repo:
hoy `test:integration` (supertest + BD) corre solo post-build, y no existe un subconjunto "estrecho/source-level" que dé
feedback temprano en el PR.

Este change añade esa capa estrecha en **Stage 2 (Pre-Build — Validate)**, sin tocar los integration tests amplios del
Stage 4 ni las cajas SECURITY/QUALITY del Stage 4 (que se ajustarán después).

## What Changes

- **Nueva suite de integración estrecha (source-level)** en `apps/server`: tests de un solo punto de integración
  (repositorios/DAOs contra PostgreSQL real vía Testcontainers) que corren sobre `src/` sin compilar ni levantar la app.
- **Separación de scripts**: `test:integration:narrow` (Stage 2, rápido, source-level) vs `test:integration` (Stage 4,
  amplio, post-build). Configuración Vitest dedicada (`vitest.narrow.config.ts`) que NO toca la config compartida.
- **CI**: el subconjunto estrecho se ejecuta en el stage Pre-Build (Stage 2) en paralelo con los unit tests, con
  `fail-fast` para abortar antes del build si falla.
- **Regla de decisión documentada**: una prueba es "estrecha" solo si (a) no necesita el artifact compilado, (b) es rápida
  (< ~1–2 min por suite) y (c) prueba un único punto de integración; si alguna falla → va a Stage 4.
- **Paridad de versión con prod**: la imagen Testcontainers se pinea a la versión de PostgreSQL de producción (no se
  afirma "contra la imagen de producción", solo paridad de versión de dependencias).
- **Docs**: nota en `docs/ci-cd/ci-cd-pipeline-empresarial.md` (§23.3 Stage 2) y en `docs/quality/testing-architecture.md`
  sobre la regla de decisión y los cuidados (no mockear lo que se prueba, limpieza de contenedores, no tests lentos).
- **BREAKING**: No aplica — es tooling de testing y documentación; no se modifican contratos de API, flujos de usuario,
  producción ni staging.

## Capabilities

### New Capabilities

- `ci-stage2-narrow-integration`: Integración estrecha (source-level) en Stage 2 — repositorios/DAOs contra PostgreSQL
  real vía Testcontainers, ejecutable en local y en CI antes del build, con regla de decisión documentada y paridad de
  versión con prod. Se apoya en el Stage 4 (integración amplia) sin duplicar sus requisitos.

### Modified Capabilities

- `ci-prebuild-substage-structure`: el agregador `prebuild-tests-complete` ahora incluye el job `test-integration-narrow`
  (décimo miembro), además de los 5 originales y los gates de higiene/cobertura (snapshot-update-gate, client-snapshot-size,
  coverage-floor-guard, coverage-full-gate). El contrato "exactly 5 jobs" se actualiza a la lista real.
- Ninguna otra: el Stage 4 (POST-BUILD INTEGRATE) y sus cajas SECURITY/QUALITY quedan intactos; este change solo añade la
  capa estrecha encima del Stage 2.

## Impact

- **`apps/server/package.json`**: nuevo script `test:integration:narrow` (y posiblemente `@testcontainers/postgresql` si
  no está ya declarado).
- **Nuevos archivos de test**: `apps/server/src/**/__tests__/*.narrow.integration.test.ts` (o sufijo acordado) + config
  `apps/server/vitest.narrow.config.ts`.
- **CI**: job/step en el stage Pre-Build (Stage 2) de `ci.yml` que corre el subconjunto estrecho en paralelo con los
  unit tests, con `fail-fast` y `max-parallel` acotado.
- **Docs**: `docs/ci-cd/ci-cd-pipeline-empresarial.md` (§23.3 Stage 2, ya anotado) y `docs/quality/testing-architecture.md`.
- **No afecta**: Stage 4 (integración amplia), cajas SECURITY/QUALITY del Stage 4, producción, staging, ni flujos de
  la aplicación. Los integration tests amplios siguen corriendo post-build contra el artifact del Stage 3.

## Non-goals

- No reemplaza ni mueve los integration tests amplios del Stage 4 (supertest, Pact, E2E efímero, Schemathesis).
- No añade IAST, fuzz, SonarQube ni depcheck (esas cajas del Stage 4 se ajustarán después).
- No introduce mutation testing, chaos, Lighthouse ni DAST (fuera de alcance de este change).
- No cambia la política de flaky/cuarentena (ya cubierta por `ci-flaky-quarantine` / `ci-flaky-retry`).

## Riesgos

- **Falso verde por mocks**: si los tests "estrechos" mockean la BD en lugar de usar Testcontainers real, dejan de ser
  integración. Mitigación: regla de decisión documentada + revisión de PR que verifique uso de Testcontainers real.
- **Tests lentos colándose en Stage 2**: si un test estrecho tarda >2 min, degrada el feedback del PR. Mitigación:
  timeout por test en Vitest + alerta si el stage supera el budget.
- **Contenedores residuales**: si `afterAll` no para el contenedor, el runner queda sucio. Mitigación: Testcontainers
  gestiona el ciclo de vida; verificar con `docker ps` en CI.
- **Confusión de naming**: sufijo `.narrow.integration.test.ts` vs `.integration.test.ts` puede confundir. Mitigación:
  documentar la convención y añadir un check de naming en lint.

## Dependencias

- Depende de `@testcontainers/postgresql` (o el módulo oficial disponible) y de Docker en el runner de CI
  (`ubuntu-latest` ya tiene Docker).
- Se apoya en la guía §23.3 (Stage 2) y en Fowler/AWS (integración estrecha pre-build). No depende de otros changes
  abiertos.
