# Tasks

## 1. Vitest 5 upgrade (P1, prerequisito)

- [x] 1.1 Actualizar vitest a v5.1.2+ en package.json (root, client, server) y verificar instalación
- [x] 1.2 Verificar compatibilidad con Node >=22.12 y Vite >=6.4
- [x] 1.3 Auditar snapshot churn: ejecutar suite completa y documentar cambios por pretty-format (loupe → pretty-format)
- [x] 1.4 Verificar que unawaited toMatchFileSnapshot/resolves ahora fallan (corregir tests afectados)
- [x] 1.5 Verificar que .vitest/ artifact paths no rompen CI (failure screenshots, HTML/JSON/JUnit reporters)
- [x] 1.6 Ejecutar suite completa y verificar que todos los tests pasan

## 2. PR snapshot-diff comment (P1)

- [x] 2.1 Crear script `scripts/ci/snapshot-pr-diff.mjs` que diffee .snap files e inline snapshots vs merge-base
- [x] 2.2 Implementar extracción de entries added/modified/removed por componente
- [x] 2.3 Implementar publicación/actualización de sticky PR comment (usando actions/github-script o gh)
- [x] 2.4 Agregar job en ci.yml para ejecutar el script en PRs de cliente (wirear en prebuild-tests-complete.needs + client path-scoped if: pattern ci.yml:1708)
- [ ] 2.5 Verificar que el comentario se genera correctamente en un PR de prueba

## 3. Snapshot coverage metric (P1)

- [x] 3.1 Crear script `scripts/ci/snapshot-coverage.mjs` que enumere componentes y detecte snapshot assertions
- [x] 3.2 Implementar cálculo de % componentes snapshotted
- [x] 3.3 Implementar ratchet gate (floor configurable, no puede decrecer sin aprobación)
- [x] 3.4 Agregar job en ci.yml para ejecutar el script en PRs de cliente (wirear en prebuild-tests-complete.needs + client path-scoped if: pattern ci.yml:1708)
- [x] 3.5 Verificar que el gate falla cuando % < ratchet floor

## 4. ARIA snapshots (P1)

- [x] 4.1 Crear tests ARIA en e2e con toMatchAriaSnapshot() para componentes críticos
- [x] 4.2 Implementar advisory mode (continue-on-error: true)
- [ ] 4.3 Verificar que los ARIA snapshots pasan en un PR de prueba
- [ ] 4.4 Calibrar y cambiar a blocking tras validación

## 5. Custom serializers (P2)

- [x] 5.1 Crear serializers en apps/client/src/test/serializers/ para campos volátiles (uuid, date, id)
- [x] 5.2 Configurar snapshotSerializers en vitest.config.js
- [x] 5.3 Verificar que los snapshots existentes no cambian (solo se strippean campos volátiles)
- [x] 5.4 Documentar qué campos se strippean y por qué

## 6. Subtree custom matchers (P2)

- [x] 6.1 Implementar Snapshots composable con matcher de dominio (snapshot only table subtree)
- [x] 6.2 Aplicar a datatables (F2 set) el subtree matcher con selector de celda/cabecera dentro de `<table>`
- [x] 6.3 Verificar el tamaño de las entries F2: 0 entries >50 líneas (las entries ya estaban segmentadas; ningún `.snap` cambió)
- [x] 6.4 Documentar el matcher y su uso

## 7. VRT pilot (P2)

- [x] 7.1 Reconciliar con los tests VRT existentes (`e2e/tests/visual/visual.spec.js` ya cubre signIn/signUp con `toHaveScreenshot`); no se crean tests paralelos
- [x] 7.2 Reutilizar las baselines Linux en Docker existentes (`tests/visual/visual.spec.js-snapshots/`); no se genera baseline nueva
- [x] 7.3 Reutilizar el job `visual-regression` ya blocking y calibrado; este cambio no añade un job advisory paralelo
- [ ] 7.4 Verificar que el VRT pilot pasa en un PR de prueba
- [x] 7.5 Reutilizar los umbrales calibrados existentes (`threshold: 0.2`, `maxDiffPixelRatio: 0.02`); no se cambia el threshold
- [x] 7.6 Reconciliar pilot con infraestructura VRT existente (e2e/tests/visual/visual.spec.js + e2e/visual/stage7-visual.spec.js): extender configs existentes, no crear paralela

## 8. Reconciliar inconsistencia de maxOutputLength

- [x] 8.1 Verificar el valor real de maxOutputLength en vitest.config.js
- [x] 8.2 Reconciliar three-way mismatch: spec dice 10000, spec prose dice 100000, config dice 25000 (apps/client/vitest.config.js:119). Actualizar spec y config para que coincidan.
- [x] 8.3 Ejecutar suite completa para verificar que no hay truncation markers

## 9. Verificación final

- [x] 9.1 Ejecutar `openspec validate ci-snapshot-test-optimization --strict` y verificar que pasa
- [x] 9.2 Ejecutar `npm run docs:check` y verificar que pasa
- [x] 9.3 Ejecutar `npm run test:scripts` y verificar que pasa
- [x] 9.4 Ejecutar suite completa de tests (client) y verificar que pasa
- [ ] 9.5 Verificar que el pipeline CI pasa en un PR de prueba con todos los cambios
- [x] 9.6 Actualizar docs/ci-cd/pre-merge-gates-governance.md con estado "implementado" para los items completados

## Notas de implementación (2026-12-26)

- **1.3/1.6:** Vitest 5.1.2 ya activo desde `ci-unit-test-optimization`; la suite client (148 files, 361 tests) pasa sin modificar ningún `.snap` existente. No hay `toMatchFileSnapshot` en el repo; los `.resolves` existentes están con `await`.
- **2.5/4.3/7.4/9.5:** verificación CI-only pendiente de un PR de prueba real.
- **4.2/4.4:** job `aria-snapshots` en modo advisory; falta calibración para pasar a blocking.
- **6.2:** los 20 tests F2 usan `toMatchTableSnapshot` con selector dentro de `<table>`; las entries quedan ≤40 líneas (antes ya segmentadas; no hubo reducción de tamaño porque ningún `.snap` cambió).
- **7.x:** el pilot se reconcilia con la infraestructura VRT existente (`playwright.visual.config.js` + `e2e/tests/visual/visual.spec.js`, baselines Linux en Docker, job `visual-regression` ya blocking calibrado). No se creó config paralela ni baseline nueva (Docker daemon no disponible en el entorno local). La spec delta `ci-snapshot-vrt-pilot` se alinea con esta decisión: reutiliza el job blocking existente y no añade pilot advisory.
- **Revisión (2026-12-27):** se corrigieron los hallazgos del review: spec VRT/ARIA alineadas con la implementación real, escenarios negativos y test de integración git para `snapshot-pr-diff`, snapshot inline fuera de `*.ui.test.jsx`, comentario obsoleto eliminado, `src/test/` excluido de la cobertura, docs de determinismo actualizadas, script del PR ejecutado desde la rama base con el token de escritura.
