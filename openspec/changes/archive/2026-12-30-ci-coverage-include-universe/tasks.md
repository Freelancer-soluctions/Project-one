# Tasks

## 1. Medición — dry run del floor drop

- [x] 1.1 Agregar temporalmente `coverage.include: ['src/**/*.{js,ts}']` al config del server y ejecutar `npm run test:coverage:unit:ci --workspace=apps/server` para medir el floor drop
- [x] 1.2 Agregar temporalmente `coverage.include: ['src/**/*.{js,jsx,ts,tsx}']` al config del client y ejecutar `npm run test:coverage --workspace=apps/client` para medir el floor drop
- [x] 1.3 Documentar el magnitude del drop: global (4 métricas) + per-glob (client hooks/components, server schemas/constants/pagination) + critical paths

## 2. Absorber floor drop — excepción auditada

- [x] 2.1 Agregar excepción auditada en `.coverage-baseline.json` para el drop del floor (reason: "Universe stabilization: coverage.include added, unimported files now count as 0%", owner, approvedAt) — una excepción por path (global + cada glob + critical paths) con campos from/to/reason/owner/approvedAt
- [x] 2.2 Bajar thresholds en ambos configs (statements, branches, functions, lines) a los valores medidos en 1.x, en el mismo commit que la excepción (sin esto la excepción es "stale" y baseline check falla)
- [x] 2.3 Bajar thresholds per-glob y critical-path floors a los valores medidos (client src/hooks/\*\*, server schemas/constants/pagination, critical-paths.json)
- [x] 2.4 Verificar que `npm run coverage:baseline:check` pasa con las nuevas excepciones
- [x] 2.5 Regenerar bloque de figuras gestionadas en `docs/learning/coverage-tripwire-floor-ratchet.md`

## 3. Implementar coverage.include permanente

- [x] 3.1 Agregar `coverage.include: ['src/**/*.{js,ts}']` permanentemente a `apps/server/vitest.config.ts`
- [x] 3.2 Agregar `coverage.include: ['src/**/*.{js,jsx,ts,tsx}']` permanentemente a `apps/client/vitest.config.js`
- [x] 3.3 Verificar que `npm run coverage:check` pasa con los nuevos configs

## 4. Verificar semántica perFile en Vitest 5.1.2

- [x] 4.1 Crear un test controlado: agregar un glob threshold con perFile: true para un archivo que no cumple el threshold, ejecutar Vitest 5.1.2, y observar si Vitest evalúa perFile dentro del glob o lo ignora
- [x] 4.2 Documentar el resultado: si Vitest ignora perFile (como en 4.1.11), `check-coverage.mjs` sigue siendo el único enforcer; si cambió, ajustar el guard
- [x] 4.3 Actualizar comentarios stale en ambos configs y docs: "Vitest 4.1.11" → "Vitest 5.1.2" en vitest.config.ts:58-60, vitest.config.js:58, check-coverage.mjs:13-14, docs/learning/coverage-tripwire-floor-ratchet.md:132

## 5. CI guard assertion

- [x] 5.1 Agregar script `scripts/ci/coverage-include-check.mjs` que importa ambos configs y aserta `config.test.coverage.include` definido (patrón: coverage-baseline.mjs:175-183); agregar step en `coverage-floor-guard` job
- [x] 5.2 Verificar que el job `coverage-floor-guard` pasa con la nueva assertion

## 6. Verificación

- [x] 6.1 Ejecutar `npm run coverage:check` — pasa
- [x] 6.2 Ejecutar `npm run coverage:baseline:check` — pasa
- [x] 6.3 Ejecutar `openspec validate ci-coverage-include-universe --strict` — pasa
- [x] 6.4 Agregar test unitario que aserta `config.test.coverage.include` definido en ambos configs (traza scenario "Include configured")
- [x] 6.5 Agregar test de integración que verifica un archivo no-importado aparece a 0% en coverage-summary.json (traza scenario "Unimported files appear at 0%")
- [x] 6.6 Ejecutar `npm run docs:check` — sin hallazgos
