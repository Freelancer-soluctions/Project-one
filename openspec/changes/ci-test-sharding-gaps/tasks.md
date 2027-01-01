# Tasks

## 1. Blob path fix (F1)

- [ ] 1.1 Verificar en CI logs si "vitest blob reports missing" aparece en client coverage merge gate
- [ ] 1.2 Si roto: corregir client blob path para que coincida con Vitest 5 defaults (`.vitest/blob/`) o usar path explícito (`.vitest-reports/blob.json` como server)
- [ ] 1.3 Mirror server pattern: agregar `--outputFile.blob=.vitest-reports/blob.json` a `test:coverage:ci` y `test:changed:ci` en apps/client/package.json
- [ ] 1.4 Verificar que ci.yml validates/uploads/merges from the same directory

## 2. Bridge job reconciliation (F8)

- [ ] 2.1 Decidir: rename spec requirement (merge folded into client-coverage) o add separate bridge job
- [ ] 2.2 Si add job: crear `test-unit-client-merge` que descarga artifacts, merge JUnit, publica one check
- [ ] 2.3 Actualizar spec `ci-test-sharding` para reflejar la decisión
- [ ] 2.4 Verificar que coverage merge gate sigue funcionando

## 3. Per-shard artifact naming (F4)

- [ ] 3.1 Suffix all artifacts with shard index: `flaky-evidence-client-${{ matrix.shard || 1 }}`, `tia-history-client-${{ matrix.shard || 1 }}`
- [ ] 3.1b Actualizar patrones de descarga en client-coverage (flaky-evidence-client-_) y bridge job (tia-history-client-_)
- [ ] 3.2 Implement JUnit merge: fixed-name bridge job downloads all shard JUnit artifacts, merges, publishes one check per workspace
- [ ] 3.3 Verificar que no hay collision de artifacts con N=2
- [ ] 3.4 Verificar que JUnit check es único por workspace

## 4. Duration-based balancing (F2)

- [ ] 4.1 Evaluar `vitest-shard-balancer` (DurationSequencer LPT bin-packing + TimingsReporter)
- [ ] 4.2 Documentar decisión: adoptar vitest-shard-balancer o esperar Vitest#9184
- [ ] 4.3 Si adoptar: renegotiate `sequence.sequencer` ownership boundary
- [ ] 4.4 Si adoptar: feed tia-history.json per-file durations as timing source

## 5. Adaptive sizing (F3)

- [ ] 5.1 Wire `shard-plan.mjs` en test-discovery: `SHARDS=$(node scripts/ci/shard-plan.mjs --selected=$N --maxShards=4 --perShardBudget=50)`
- [ ] 5.2 Emitir shard matrix con computed shard count: `client-matrix={"include":[{"shard":1,"shardCount":$SHARDS},...]}`
- [ ] 5.3 Verificar que adaptive sizing solo activa con sharding enabled (suites > 5-8 min)
- [ ] 5.4 Verificar que N=1 (single runner) cuando suites under threshold

## 6. Selection centralization (F5)

- [ ] 6.1 Resolver scope+selection en test-discovery (run tia-select in audit mode)
- [ ] 6.2 Emitir selected-file list as artifact
- [ ] 6.3 Derivar shard count from selection size via shard-plan.mjs
- [ ] 6.4 Shard legs consumen selected-file list (no re-run tia-select)

## 7. Completeness check (F6)

- [ ] 7.1 Post-merge: assert numTotalTests in merged JSON ≈ sum of shard JSONs
- [ ] 7.2 O count test files in merged blob vs `vitest list --filesOnly`
- [ ] 7.3 Implementar incondicionalmente (spec ci-test-sharding requiere union completeness como invariante)
- [ ] 7.4 Verificar que completeness check falla si falta un test file

## 8. Balance observability (F7)

- [ ] 8.1 Bridge job agrega per-shard durations from vitest-results.json artifacts
- [ ] 8.2 Publicar max/min ratio, straggler share, billed-minutes vs baseline en step summary
- [ ] 8.3 Append balance metrics a JSON artifact (retention 90d)
- [ ] 8.4 Verificar que balance metrics se publican correctamente

## 9. Verificación

- [ ] 9.0 Agregar escenarios negativos a specs que solo tienen positivos (sharding-blob-path-fix, sharding-bridge-reconciliation, sharding-artifact-naming, sharding-duration-balancing, sharding-adaptive-sizing, sharding-selection-centralization, sharding-completeness-check, sharding-balance-observability)
- [ ] 9.1 Ejecutar `openspec validate ci-test-sharding-gaps --strict` — pasa
- [ ] 9.2 Ejecutar `npm run docs:check` — sin hallazgos
- [ ] 9.3 Verificar que CI jobs modificados son válidos (actionlint)
- [ ] 9.4 Actualizar docs/learning/test-sharding.md con nuevos patrones
- [ ] 9.5 Verificar que sharding sigue dormant (N=1) cuando suites under threshold
