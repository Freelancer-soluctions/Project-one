## 1. Setup de Testcontainers y config dedicada

- [x] 1.1 Verificar que `@testcontainers/postgresql` (o el módulo oficial disponible) está declarado en `apps/server/package.json`; si no, añadirlo como devDependency y ejecutar `npm install` (pin en lockfile).
- [x] 1.2 Crear `apps/server/vitest.narrow.config.ts` que extienda la config base vía `mergeConfig` y registre `globalSetup`/`globalTeardown` de Testcontainers solo para corridas estrechas — NO tocar `vitest.config.*` compartido.
- [x] 1.3 Añadir script `test:integration:narrow` en `apps/server/package.json` apuntando a `vitest.narrow.config.ts`.
- [x] 1.4 Documentar la convención de naming (`.narrow.integration.test.ts` o `__tests__/narrow/`) en `docs/quality/testing-architecture.md`.

## 2. Tests de integración estrecha (source-level)

- [x] 2.1 Crear al menos un test estrecho de ejemplo (p.ej. repositorio de usuarios contra PostgreSQL real vía Testcontainers) en `apps/server/src/**/__tests__/*.narrow.integration.test.ts`, con teardown de `globalSetup` que derriba el contenedor.
- [x] 2.2 Verificar que el test opera sobre `src/` sin compilar ni levantar la app (sin `npm run build`, sin imagen Docker del Stage 3).
- [x] 2.3 Verificar que la imagen Testcontainers está pineada a la versión de PostgreSQL de producción (tag o digest, no `latest`).
- [x] 2.4 Verificar que el test falla con mensaje claro si Docker no está disponible (nunca skip silencioso).

## 3. Verificación local

- [x] 3.1 Correr `npm run test:integration:narrow` desde `apps/server` con Docker disponible → pasa.
- [x] 3.2 Verificar que no queda ningún contenedor de test residual (`docker ps` limpio).
- [x] 3.3 Verificar que los tests unitarios (`npm run test`) siguen pasando sin cambios y sin forzar Docker.

## 4. Verificación en CI (Stage 2 — Pre-Build)

- [x] 4.1 Añadir job/step en el stage Pre-Build de `ci.yml` que corre `test:integration:narrow` en paralelo con los unit tests (timeout acotado `timeout-minutes: 10`, N=1 sin matriz, aborto temprano vía gate de build); el fallo tiñe `prebuild-tests-complete`.
- [x] 4.1b Añadir el job a `prebuild-tests-complete.needs` y verificar que un fallo tiñe `ci-complete` (sin esto el gate es cosmético).
- [x] 4.2 Verificar que el job corre en `ubuntu-latest` (Docker disponible) sin service container adicional.
- [x] 4.3 Verificar que si el subconjunto estrecho falla, aborta el pipeline antes del build.

## 5. Documentación

- [x] 5.1 Verificar que `docs/ci-cd/ci-cd-pipeline-empresarial.md` §23.3 Stage 2 ya refleja la integración estrecha admitida (anotado).
- [x] 5.2 Documentar la regla de decisión (3 condiciones) y los cuidados (no mockear lo que se prueba, limpieza, no tests lentos) en `docs/quality/testing-architecture.md`.

## 6. Verificación final

- [x] 6.1 Verificar que no se duplican requisitos del Stage 4 (integración amplia) — este change solo añade la capa estrecha.
- [x] 6.2 Verificar que no se tocaron las cajas SECURITY/QUALITY del Stage 4 ni el Stage 4 TESTING amplio.
- [x] 6.3 Confirmar que no hay impacto en producción/staging: sin cambios de API, BD ni flujos de la aplicación.
