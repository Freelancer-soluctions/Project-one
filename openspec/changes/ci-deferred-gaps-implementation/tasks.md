# Tasks

## 0. Prerequisites

- [ ] 0.1 Verificar que `ci-coverage-enforcement-improvements`, `pbt-candidate-locations` y `ci-coverage-include-universe` están implementados (o documentar merge-order si no)

## 1. E2E coverage

- [ ] 1.1 Agregar Playwright fixture para `startJSCoverage`/`stopJSCoverage` en e2e tests
- [ ] 1.1b Instalar `v8-to-istanbul` como devDependency
- [ ] 1.2 Convertir output V8 a lcov via `v8-to-istanbul`
- [ ] 1.3 Merge E2E lcov con unit/integration lcov para Sonar
- [ ] 1.4 Upload E2E coverage como artifact separado
- [ ] 1.5 Verificar que E2E coverage aparece en Sonar

## 2. Codecov evaluation

- [ ] 2.1 Crear documento de evaluación en `docs/ci-cd/` (Codecov vs. self-hosted)
- [ ] 2.2 Documentar decisión: adoptar Codecov o self-hosted suficiente
- [ ] 2.3 Si adoptar: crear `codecov.yml` + uploader en workflows
- [ ] 2.4 Si no adoptar: documentar por qué self-hosted es suficiente

## 3. fast-check 5.0 migration

- [ ] 3.1 Bump fast-check de 4.10.2 a 4.11.0 (latest 4.x)
- [ ] 3.2 Ejecutar `v5/preUpgrade` codemod
- [ ] 3.3 Bump a 5.0.0
- [ ] 3.3b Ejecutar codemod `v5/minimal` post-upgrade (`npx @fast-check/codemod@latest v5/minimal`)
- [ ] 3.3c Instalar `@fast-check/codemod` como devDependency
- [ ] 3.4 Actualizar imports ESM en todos los property test files
- [ ] 3.5 Verificar que todos los PBT tests pasan

## 4. interruptAfterTimeLimit

- [ ] 4.1 Agregar plugin `interruptAfterTimeLimit` a async property tests
- [ ] 4.2 Documentar timeout value y rationale

## 5. Vitest native PBT evaluation

- [ ] 5.1 Evaluar Vitest 5.2+ native PBT features (cuando estable)
- [ ] 5.2 Documentar decisión: adoptar o mantener @fast-check/vitest
- [ ] 5.3 Si adoptar: migrar properties sin cambio de comportamiento

## 6. Component prop PBT

- [ ] 6.1 Seleccionar 3 componentes UI críticos para prop PBT
- [ ] 6.2 Crear `*.properties.unit.test.jsx` con fast-check + RTL
- [ ] 6.3 Assert a11y invariants (exactly one h1, all buttons named)
- [ ] 6.4 Verificar que tests pasan

## 7. Narrow image cache

- [ ] 7.1 Agregar step en ci.yml: `docker pull` + `actions/cache` + `docker save`/`load` para persistir layers entre runs (no solo pre-pull, que solo mueve el download)
- [ ] 7.2 Medir startup time antes/después y documentar delta

## 8. Narrow TIA

- [ ] 8.1 Crear `test:narrow:changed` script usando `tia-select.mjs`
- [ ] 8.2 Documentar condición de activación (suite ≥8 archivos)
- [ ] 8.3 Verificar fail-open-to-full-suite guard

## 9. Local container reuse

- [ ] 9.1 Agregar `withReuse()` gated a `!CI` en globalSetup
- [ ] 9.2 Documentar que requiere TRUNCATE reset (F2 de narrow)
- [ ] 9.3 Verificar que local runs son más rápidos

## 10. Pool limits

- [ ] 10.1 Agregar `?connection_limit=5` a DATABASE_URL en globalSetup
- [ ] 10.2 Documentar pool limit y rationale

## 11. Multi-container/Redis

- [ ] 11.1b Instalar `@testcontainers/redis` como devDependency
- [ ] 11.1 Agregar soporte condicional para Redis container en globalSetup
- [ ] 11.2 Documentar cuándo activar (primer test cache-dependent)

## 12. Testcontainers Cloud evaluation

- [ ] 12.1 Crear documento de evaluación en `docs/ci-cd/`
- [ ] 12.2 Documentar decisión: adoptar o self-hosted suficiente
- [ ] 12.3 Abordar implicaciones de governance (tokens externos en CI)

## 13. Verificación

- [ ] 13.1 Ejecutar `openspec validate ci-deferred-gaps-implementation --strict` — pasa
- [ ] 13.2 Ejecutar `npm run docs:check` — sin hallazgos
- [ ] 13.3 Verificar que CI jobs modificados son válidos (actionlint)
