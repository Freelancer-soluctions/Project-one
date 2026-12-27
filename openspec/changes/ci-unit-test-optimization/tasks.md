# Tasks

## 1. Vitest 4→5 upgrade (P0)

- [ ] 1.1 Actualizar vitest a v5.1.2+ en package.json (root, client, server) y verificar instalación
- [ ] 1.2 Verificar compatibilidad con Node ≥22.12 y Vite ≥6.4
- [ ] 1.3 Ejecutar suite completa de tests (client + server) y corregir breaking changes (65 cambios)
- [ ] 1.4 Verificar que `npm run docs:check` y `npm run lint` pasan
- [ ] 1.5 Verificar que `npm run test:scripts` pasa

## 1b. MODIFIED delta sync (ci-flaky-quarantine, ci-caching)

- [ ] 1b.1 Verificar que el MODIFIED delta de ci-flaky-quarantine se sincroniza correctamente con openspec/specs/ci-flaky-quarantine/spec.md
- [ ] 1b.2 Verificar que el MODIFIED delta de ci-caching se sincroniza correctamente con openspec/specs/ci-caching/spec.md
- [ ] 1b.3 Verificar que el structural test valida la coherencia entre deltas y specs existentes

## 2. CI parallelization (P0)

- [ ] 2.1 Ejecutar `vitest doctor` en ambos workspaces y documentar issues
- [ ] 2.2 Cambiar `maxWorkers: 1` → `pool: 'threads'` con workers múltiples en ci configs (client y server)
- [ ] 2.3 Verificar que `isolate: true` se mantiene en ambos configs
- [ ] 2.4 Ejecutar tests en CI y verificar que no hay race conditions
- [ ] 2.5 Comparar duración total vs. baseline serializada y documentar mejora
- [ ] 2.6 Verificar determinismo de snapshots bajo pool: threads (client-snapshot-testing spec.md:79 referencia maxWorkers: 1 + pool: forks como garantía de determinismo)

## 3. Transform-cache CI caching (P1)

- [ ] 3.1 Acotar el `path:` de cache en setup-monorepo de `node_modules/.cache` a subdirectorios específicos (excluyendo `vitest`) para que el results cache no se cachee
- [ ] 3.2 Agregar step de cache de `node_modules/.vite`, `apps/client/node_modules/.vite` y `apps/server/node_modules/.vite` keyed on `hashFiles('**/package-lock.json')` con restore-keys
- [ ] 3.3 Verificar que el cache se restaura correctamente en un PR de prueba
- [ ] 3.4 Verificar que el results cache NO se cachea (señal no-determinista)

## 4. Flaky auto-detection cross-run (P1)

- [ ] 4.1 Extender `flaky-metric.mjs` para usar la métrica trailing-14-day, >=10 runs, pass-rate <95% (existente en ci-flaky-quarantine) como evidencia base; agregar detección cross-run (mismo SHA, outcomes flippantes) como señal adicional
- [ ] 4.2 Implementar auto-quarantine: agregar a .github/flaky-quarantine.yml si failure-rate ≥3 en 5 runs
- [ ] 4.3 Implementar auto-move to Fixed: remover de quarantine si pasa en N runs consecutivos
- [ ] 4.4 Generar reporte de tests flaky en cada run de CI (artifact)
- [ ] 4.5 Verificar que la detección cross-run funciona en un PR de prueba

## 5. Async leak detection (P1)

- [ ] 5.1 Activar `detectAsyncLeaks: true` en configs de CI (client y server)
- [ ] 5.2 Activar `logHeapUsage: true` en configs de CI
- [ ] 5.3 Verificar que los tests existentes no reportan leaks
- [ ] 5.4 Instalar `@memlab/core` como devDependency y verificar instalación
- [ ] 5.5 Crear tests de retención con `tagObject` + `hasObjectWithTag` para componentes críticos

## 6. Benchmark regression gate (P2)

- [ ] 6.1 Crear archivos `.bench.ts` para componentes críticos de performance
- [ ] 6.2 Commitear baselines con `writeResult`/`bench.from()`
- [ ] 6.3 Crear job de benchmark en ci.yml (nightly, non-blocking)
- [ ] 6.4 Verificar que el gate detecta regresión en un PR de prueba
- [ ] 6.5 Calibrar threshold y cambiar a blocking tras validación

## 7. Vitest Browser Mode (P2)

- [ ] 7.1 Instalar `@vitest/browser-playwright` como devDependency
- [ ] 7.2 Configurar Browser Mode para componentes DOM-heavy seleccionados
- [ ] 7.3 Verificar que Browser Mode tests corren en CI (advisory, non-blocking)
- [ ] 7.4 Documentar qué componentes usan Browser Mode vs jsdom

## 8. Verificación final

- [ ] 8.1 Ejecutar `openspec validate ci-unit-test-optimization --strict` y verificar que pasa
- [ ] 8.2 Ejecutar `npm run docs:check` y verificar que pasa
- [ ] 8.3 Ejecutar `npm run test:scripts` y verificar que pasa
- [ ] 8.4 Ejecutar suite completa de tests (client + server) y verificar que pasa
- [ ] 8.5 Verificar que el pipeline CI pasa en un PR de prueba con todos los cambios
- [ ] 8.6 Actualizar docs/ci-cd/pre-merge-gates-governance.md con estado "implementado" para los items completados
