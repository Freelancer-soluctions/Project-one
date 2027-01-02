# Tasks

## 1. Duration tie-break (A)

- [x] 1.1 Agregar campo `duration` a tia-history.mjs (endTime - startTime) en el formato de almacenamiento
- [x] 1.2 Agregar tier de duración en `orderSpecs()` de vitest.sequencer.js (más largo primero, después de failure count, antes de path tie-break)
- [x] 1.3 Mantener `orderSpecs` con tier degradado (flaky/quarantine) sin historial; inyectar duración de `super.sort()` como tie-break adicional (NO delegar enteramente a super.sort)
- [x] 1.4 Verificar que duration tie-break no rompe tests existentes (shuffle audit)
- [x] 1.5 Agregar unit tests para duration tier + fallback en scripts/ci/vitest-sequencer.test.mjs

## 2. Multi-seed audit + confirmation rerun (B)

- [x] 2.1 Actualizar comentario del workflow (order-dependence-audit.yml:20-21) que dice "ampliar seeds es una decisión posterior"
- [x] 2.2 Cambiar order-dependence-audit.yml de single seed a matrix de 3 seeds (4242, 777, 31337)
- [x] 2.3 Agregar job de confirmation rerun: re-ejecutar el mismo seed que falló
- [x] 2.4 Si confirmation pasa → flaky (send to flaky triage); si falla → order-dependent (flag as today)
- [x] 2.5 Verificar que multi-seed audit funciona en dry run

## 3. TTFF/hit-rate trend (C)

- [x] 3.0 Restaurar `ttff-trend.jsonl` del artifact anterior antes de append (patrón ci.yml:824-828)
- [x] 3.1 Agregar modo `--append` a ttff-metric.mjs (append a reports/ttff-trend.jsonl)
- [x] 3.2 Agregar modo `--report` a ttff-metric.mjs (render trend)
- [x] 3.3 Agregar step en ci.yml para append después de tests (advisory, if: always())
- [x] 3.4 Subir ttff-trend.jsonl como artifact (retention 90d)
- [x] 3.5 Verificar que append y report funcionan
- [x] 3.6 Agregar unit tests para --append/--report en scripts/ci/ttff-metric.test.mjs

## 4. --last-failed para loop local (D)

- [x] 4.1 Agregar `"test:last-failed": "vitest run --last-failed --passWithNoTests"` a apps/client/package.json
- [x] 4.2 Agregar `"test:last-failed": "vitest run --last-failed --passWithNoTests"` a apps/server/package.json
- [x] 4.3 Documentar en local TIA workflow

## 5. Recency weighting (E)

- [x] 5.1 Cambiar `failureCounts()` para usar peso temporal: `weight = failures * (index+1)/runs.length`
- [x] 5.2 Actualizar spec de "plain failure-count ordering" a "recency-weighted failure-count ordering" (via delta MODIFIED, no edit directo al main spec)
- [x] 5.3 Verificar que recency weighting no rompe tests existentes
- [x] 5.4 Agregar unit tests para recency formula en scripts/ci/vitest-sequencer.test.mjs

## 6. Shard × ordering precedence ADR (F)

- [x] 6.1 Crear ADR en docs/ documentando: fail-first within-shard, hash-based shard assignment, duration-based split deferred
- [x] 6.2 Referenciar ci-test-sharding spec

## 7. Framework limits documentation (G)

- [x] 7.1 Agregar sección en docs/learning/smart-test-ordering.md documentando:
  - Per-test ordering: framework limitation (sort() is file-level)
  - ML ordering: overkill at current scale
  - Mutation × ordering: no Stryker hook, marginal benefit
  - Cross-workspace ordering: parallel jobs, out of sequencer scope
- [x] 7.2 Actualizar spec smart-test-ordering con non-goals

## 8. Verificación

- [x] 8.0 Agregar escenarios negativos a specs que solo tienen positivos (smart-ordering-duration, smart-ordering-trend, smart-ordering-recency, smart-ordering-last-failed, smart-ordering-shard-precedence, smart-ordering-framework-limits)
- [x] 8.1 Ejecutar `openspec validate ci-smart-ordering-gaps --strict` — pasa
- [x] 8.2 Ejecutar `npm run docs:check` — sin hallazgos
- [x] 8.3 Verificar que CI jobs modificados son válidos (actionlint)
- [x] 8.4 Actualizar docs/traceability/ci-smart-ordering-gaps.md RTM
- [x] 8.5 Verificar que TIA sigue funcionando (dry run en PR de prueba)
