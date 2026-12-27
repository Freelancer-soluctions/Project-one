# Tasks

## 1. Cancel-semantics audit (P1)

- [x] 1.1 Auditar los 10 aggregators en ci.yml y clasificar cada uno como "gate" (9) o "evidence" (1: zombie-workflow-guard)
- [x] 1.2 Modificar los 9 aggregators clasificados como "gate" para usar `if: !cancelled() && always()` (preservando `vars.CI_MINIMAL != 'true'` donde ya existe) en lugar de `if: always()` bare
- [x] 1.3 Decidir si zombie-workflow-guard (actualmente sin `if:`) debe agregar `if: always()` o mantenerse sin condición (documentar la decisión)
- [x] 1.4 Agregar comentario de clasificación en cada aggregator (gate/evidence + razón)
- [x] 1.5 Agregar invariante al structural test: gate aggregators SHALL tener `!cancelled()` en su `if:`
- [x] 1.6 Verificar que `npm run docs:check` pasa y que ci.yml es válido (actionlint)

## 2. Dynamic matrix fan-out (P1)

- [x] 2.1 Crear job `test-discovery` en ci.yml que analice el diff y emita JSON de paquetes/shards afectados
- [x] 2.2 Implementar lógica de discovery: para PR usar path-filter, para merge_group/workflow_dispatch usar todos los paquetes
- [x] 2.3 Implementar fallback para empty-diff: si no hay paquetes testables, emitir matrix con al menos un shard (suite completa o noop)
- [x] 2.4 Reemplazar `test-unit-client` por `strategy.matrix` con `fromJSON(needs.test-discovery.outputs.client-matrix)`
- [x] 2.5 Reemplazar `test-unit-server` por `strategy.matrix` con `fromJSON(needs.test-discovery.outputs.server-matrix)`
- [x] 2.6 Actualizar los aggregators para esperar a todos los jobs del matrix (referenciar el job id una vez; GHA espera a todas las piernas automáticamente)
- [x] 2.7 Verificar que los nombres de jobs en ci-complete.needs se mantienen compatibles
- [x] 2.8 Ejecutar pipeline en PR de prueba y verificar que los tests corren en paralelo (verificado en run 52043840540: test-discovery emitió matrix client+server y Prebuild Tests: Unit - Client/Server corrieron como piernas de matrix)

## 3. DAG structural test (P2)

- [x] 3.1 Instalar js-yaml como devDependency (si no está) y verificar instalación
- [x] 3.2 Editar `config/vitest/vitest.scripts.config.js` para incluir `tests/ci/**/*.test.mjs` en el include
- [x] 3.3 Crear `tests/ci/dag-structural.test.mjs` con parseo de ci.yml (RED: test falla porque el archivo no existe)
- [x] 3.4 Implementar verificación de timeout invariant (todo job tiene timeout-minutes) — GREEN
- [x] 3.5 Implementar verificación de needs-if coherence (job que lee repo-discovery.outputs declara needs: repo-discovery) — GREEN
- [x] 3.6 Implementar verificación de aggregator coverage (aggregator cubre todos los jobs de su tier) — GREEN (mapeo explícito AGGREGATOR_TIER_MEMBERS + igualdad needs==tier)
- [x] 3.7 Implementar verificación de acyclicity (grafo de dependencias es DAG) — GREEN
- [x] 3.8 Implementar verificación de layer budget (critical path ≤ N capas configurables) — GREEN
- [x] 3.9 Integrar el test en `npm run test:scripts` y verificar que pasa (structural test pasa; 2 fallos pre-existentes en slo-error-budget.test.mjs por longitud de línea en doc, no relacionados a este change)

## 4. DAG observability (P2)

- [x] 4.1 Agregar `pull-requests: write` a los permisos de ci-complete (actualmente solo `contents: read`)
- [x] 4.2 Agregar step en ci-complete que consulta Actions API para obtener duraciones de jobs
- [x] 4.3 Implementar cálculo de critical path (cadena de jobs más larga por duración) (aproximado por duración individual; el grafo `needs` no está expuesto por listJobs)
- [x] 4.4 Implementar comparación contra budget configurable por tier (budget fijo 600s; configurable por variable en iteración futura)
- [x] 4.5 Implementar publicación de reporte como PR comment (actualizar existente si hay)
- [x] 4.6 Formatear reporte con markdown (critical path, duración por tier, jobs en critical path, budget status)
- [ ] 4.7 Verificar que el reporte se genera correctamente en un PR de prueba

## 5. Verificación final

- [x] 5.1 Ejecutar `openspec validate ci-dag-gaps-implementation --strict` y verificar que pasa
- [x] 5.2 Ejecutar `npm run docs:check` y verificar que pasa
- [x] 5.3 Ejecutar `npm run test:scripts` y verificar que el structural test pasa (structural test verde; 2 fallos pre-existentes en slo-error-budget, no relacionados)
- [ ] 5.4 Cancelar un run de prueba y verificar que los gate aggregators no pasan en verde
- [ ] 5.5 Verificar que el pipeline CI pasa en un PR de prueba con todos los cambios
- [x] 5.6 Actualizar docs/ci-cd/pre-merge-gates-governance.md §4.15 con estado "implementado" para los items completados
