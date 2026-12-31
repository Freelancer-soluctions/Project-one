# Tasks

## 0. Prerequisites

- [x] 0.1 Verificar que ci-coverage-enforcement-improvements, pbt-candidate-locations y ci-coverage-include-universe estan implementados (o documentar merge-order si no)

## 1. Record dependencies (F1)

- [x] 1.1 Agregar `experimental: { recordDependencies: true }` a `apps/client/vitest.config.js`
- [x] 1.2 Agregar `experimental: { recordDependencies: true }` a `apps/server/vitest.config.ts`
- [x] 1.3 Agregar cache de dependencies.json en ci.yml (actions/cache keyed on lockfile, targetear cacheDir exacto)
- [x] 1.4 Verificar que dependencies.json se genera y se restaura correctamente (assert cache hit)
- [x] 1.5 Verificar que `dependencies.json` se genera y se restaura correctamente

## 2. forceRerunTriggers para fixtures (F5)

- [x] 2.1 Agregar `forceRerunTriggers` con patrones prisma/fixtures a `apps/client/vitest.config.js`
- [x] 2.2 Agregar `forceRerunTriggers` con patrones prisma/fixtures a `apps/server/vitest.config.ts`
- [x] 2.3 Verificar que cambios en fixtures fuerzan re-run completo

## 3. TIA effectiveness trend (F3)

- [x] 3.1 Crear `scripts/ci/tia-trend.mjs` con modo `--append` (jsonl) y `--report` (render)
- [x] 3.2 Agregar step en ci.yml (client y server) después de TIA run para append
- [x] 3.3 Subir `tia-trend.jsonl` como artifact (retention 90d)
- [x] 3.4 Verificar que append funciona en dry run

## 4. Coverage-map wiring (F2)

- [x] 4.1 Definir algoritmo de consumo: leer dependencies.json (F1) para obtener test-to-source edges, buscar tests que cargaron sources cambiados, union con diff-based y history-injected
- [x] 4.2 Extender phase 1 de tia-select.mjs para incluir (c) dependencies-selected como tercer miembro del union
- [x] 4.3 Implementar fallback a (a)+(b) si dependencies.json missing/stale
- [x] 4.4 Verificar que dependencies-selected tests se incluyen en la selección

## 5. Miss-detection loop (F4)

- [x] 5.1 Crear `scripts/ci/tia-miss-check.mjs` que compara nightly failures vs. would-be selection
- [x] 5.2 Agregar step en nightly-full-suite.yml (advisory, `if: always()`)
- [x] 5.3 Reportar misses con `::error::` y append a tia-trend.jsonl
- [x] 5.4 Verificar que miss detection funciona en dry run

## 6. Quarantine filter (F7)

- [x] 6.1 Reutilizar/exportar parser de quarantine-exclude.mjs en tia-select.mjs (o duplicar con tests) para filtrar injectedFiles
- [x] 6.2 Filtrar injectedFiles contra quarantine globs antes de escribir tia-selection.json
- [x] 6.3 Log count de filtrados a stderr
- [x] 6.4 Verificar que injected=N refleja solo non-quarantined

## 7. Shared packages (F8)

- [x] 7.1 Pre-add `packages/**` a shared filter en repo-discovery (dorny/paths-filter)
- [x] 7.2 Documentar como latente (activa cuando se crea shared package)

## 8. Adaptive sharding (F6)

- [x] 8.1 Crear `scripts/ci/shard-plan.mjs` que calcula `min(maxShards, ceil(selectedFiles / perShardBudget))`
- [x] 8.1b Crear job preflight tia-shard-plan que ejecuta tia-select en modo audit para contar archivos seleccionados
- [x] 8.2 Integrar en test-discovery para consumir shard matrix via fromJSON
- [x] 8.3 Verificar que adaptive sharding solo activa con TIA blocking y N>1

## 9. Integration/narrow/E2E TIA (F9)

- [x] 9.1 Verificar que test:integration:changed existe en server (ya implementado) y crear para client si no existe
- [x] 9.2 Crear `test:narrow:changed` usando tia-select.mjs (condicional ≥8 archivos)
- [x] 9.3 Documentar E2E TIA evaluation (--last-failed vs black-box path→spec)

## 10. ML evaluation (F10)

- [x] 10.1 Crear documento de evaluación en `docs/learning/` (Launchable/Meta PTS vs. current approach)
- [x] 10.2 Documentar decisión: no adoptar ML (opacity + SaaS conflicts)
- [x] 10.3 Documentar condiciones de revisit (selection ratio plateau >70%)

## 11. Verificación

- [x] 11.0 Agregar escenarios negativos a specs que solo tienen positivos (tia-record-dependencies, tia-effectiveness-trend, tia-forcererun-triggers, tia-shared-packages, tia-quarantine-filter)
- [x] 11.1 Ejecutar `openspec validate ci-tia-gaps-implementation --strict` — pasa
- [x] 11.2 Ejecutar `npm run docs:check` — sin hallazgos
- [x] 11.3 Verificar que CI jobs modificados son válidos (actionlint)
- [x] 11.4 Actualizar docs/learning/test-impact-analysis.md con nuevos patrones
- [x] 11.5 Agregar unit tests para tia-trend.mjs, tia-miss-check.mjs, shard-plan.mjs
- [x] 11.6 Verificar que TIA sigue funcionando (dry run en PR de prueba)
