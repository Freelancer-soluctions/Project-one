# Tasks

## 1. Vitest 4→5 upgrade (P0)

- [x] 1.1 Actualizar vitest a v5.1.2+ en package.json (root, client, server) y verificar instalación
- [x] 1.2 Verificar compatibilidad con Node ≥22.12 y Vite ≥6.4
- [x] 1.3 Ejecutar suite completa de tests (client + server) y corregir breaking changes (65 cambios)
- [x] 1.4 Verificar que `npm run docs:check` y `npm run lint` pasan
- [x] 1.5 Verificar que `npm run test:scripts` pasa

## 1b. MODIFIED delta sync (ci-flaky-quarantine, ci-caching)

- [x] 1b.1 Verificar que el MODIFIED delta de ci-flaky-quarantine se sincroniza correctamente con openspec/specs/ci-flaky-quarantine/spec.md
- [x] 1b.2 Verificar que el MODIFIED delta de ci-caching se sincroniza correctamente con openspec/specs/ci-caching/spec.md
- [x] 1b.3 Verificar que el structural test valida la coherencia entre deltas y specs existentes

## 2. CI parallelization (P0)

- [x] 2.1 Ejecutar `vitest doctor` en ambos workspaces y documentar issues
- [x] 2.2 Cambiar `maxWorkers: 1` → `pool: 'threads'` con workers múltiples en ci configs (client y server)
- [x] 2.3 Verificar que `isolate: true` se mantiene en ambos configs
- [ ] 2.4 Ejecutar tests en CI y verificar que no hay race conditions
- [ ] 2.5 Comparar duración total vs. baseline serializada y documentar mejora
- [x] 2.6 Verificar determinismo de snapshots bajo pool: threads (client-snapshot-testing spec.md:79 referencia maxWorkers: 1 + pool: forks como garantía de determinismo)

## 3. Transform-cache CI caching (P1)

- [x] 3.1 Acotar el `path:` de cache en setup-monorepo de `node_modules/.cache` a subdirectorios específicos (excluyendo `vitest`) para que el results cache no se cachee
- [x] 3.2 Agregar step de cache de `node_modules/.vite`, `apps/client/node_modules/.vite` y `apps/server/node_modules/.vite` keyed on `hashFiles('**/package-lock.json')` con restore-keys
- [ ] 3.3 Verificar que el cache se restaura correctamente en un PR de prueba
- [x] 3.4 Verificar que el results cache NO se cachea (señal no-determinista)

## 4. Flaky auto-detection cross-run (P1)

- [x] 4.1 Extender `flaky-metric.mjs` para usar la métrica trailing-14-day, >=10 runs, pass-rate <95% (existente en ci-flaky-quarantine) como evidencia base; agregar detección cross-run (mismo SHA, outcomes flippantes) como señal adicional
- [x] 4.2 Implementar auto-quarantine: agregar a .github/flaky-quarantine.yml si failure-rate ≥3 en 5 runs
- [x] 4.3 Implementar auto-move to Fixed: remover de quarantine si pasa en N runs consecutivos
- [x] 4.4 Generar reporte de tests flaky en cada run de CI (artifact)
- [ ] 4.5 Verificar que la detección cross-run funciona en un PR de prueba

## 5. Async leak detection (P1)

- [x] 5.1 Activar `detectAsyncLeaks: true` en configs de CI (client y server)
- [x] 5.2 Activar `logHeapUsage: true` en configs de CI
- [ ] 5.3 Verificar que los tests existentes no reportan leaks
- [x] 5.4 Instalar `@memlab/core` como devDependency y verificar instalación
- [x] 5.5 Crear tests de retención con `tagObject` + `hasObjectWithTag` para componentes críticos

## 6. Benchmark regression gate (P2)

- [x] 6.1 Crear archivos `.bench.ts` para componentes críticos de performance
- [x] 6.2 Commitear baselines con `writeResult`/`bench.from()`
- [x] 6.3 Crear job de benchmark en ci.yml (nightly, non-blocking)
- [x] 6.4 Verificar que el gate detecta regresión en un PR de prueba
- [ ] 6.5 Calibrar threshold y cambiar a blocking tras validación

## 7. Vitest Browser Mode (P2)

- [x] 7.1 Instalar `@vitest/browser-playwright` como devDependency
- [x] 7.2 Configurar Browser Mode para componentes DOM-heavy seleccionados
- [x] 7.3 Verificar que Browser Mode tests corren en CI (advisory, non-blocking)
- [x] 7.4 Documentar qué componentes usan Browser Mode vs jsdom

## 7b. Pre-push scoped tests fix (P1)

- [x] 7b.1 Agregar verificación de disponibilidad de PostgreSQL (localhost:5432) en pre-push-tests.mjs antes de ejecutar tests
- [x] 7b.2 Si DB no disponible: skip tests con aviso visible y salir con código 0 (no bloquear push)
- [x] 7b.3 Si --changed falla por error de DB: propagar error (exit 1), NO hacer fallback a suite completa
- [x] 7b.4 Si --changed ejecuta 0 tests: skip con aviso, NO hacer fallback a suite completa
- [x] 7b.5 Fallback a suite completa solo cuando --changed ejecuta tests exitosamente pero el reporte JSON no se genera
- [x] 7b.6 Verificar que el hook solo ejecuta tests de archivos cambiados cuando hay DB disponible

## 8. Verificación final

- [x] 8.1 Ejecutar `openspec validate ci-unit-test-optimization --strict` y verificar que pasa
- [x] 8.2 Ejecutar `npm run docs:check` y verificar que pasa
- [x] 8.3 Ejecutar `npm run test:scripts` y verificar que pasa
- [x] 8.4 Ejecutar suite completa de tests (client + server) y verificar que pasa
- [ ] 8.5 Verificar que el pipeline CI pasa en un PR de prueba con todos los cambios
- [x] 8.6 Actualizar docs/ci-cd/pre-merge-gates-governance.md con estado "implementado" para los items completados
