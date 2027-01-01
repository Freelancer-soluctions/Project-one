# Proposal

## Why

La investigación "state-of-the-art vs Project One" (gap analysis F1–F10) y la verificación posterior en repo y en CI confirman que el Coverage Merge Gate tiene un **defecto activo verificado** y nueve gaps de alcance: (1) el upgrade a Vitest 5.1.2 (PR #239, 31-dic) cambió la ruta de escritura del blob reporter de `.vitest-reports/` a `.vitest/blob/`, mientras `ci.yml` sigue subiendo, validando y mergeando rutas distintas en el workspace client — la cadena de merge del client está rota bajo v5 y saltará en cuanto una corrida de tests pase verde (verificado empíricamente: escritura en `.vitest/blob/`, upload de `.vitest-reports/`, ENOENT en merge sin blobs, último client-coverage verde = 27-dic bajo Vitest 4); además, (2) `vitest --merge-reports --coverage` evalúa thresholds él mismo (verificado: exit 1 con cobertura parcial), lo que derrota D18 en el carril diff-scoped; (3) el `if` de `client-coverage` es `result == 'success'` (contradice su propio comentario y el spec: el puente se saltea cuando una shard falla, en vivo: "Client Coverage: skipped"); y (4) no existen merge gates para E2E, estrecha ni artifacts de mutación, ni las prácticas SOTA de observabilidad/resiliencia del merge (timing, retry, evidencia flaky indexada). Cerramos los diez gaps en un solo change, sin diferir ninguno, incluyendo los defectos descubiertos durante la verificación.

## What Changes

- **F1 (P1) — cadena de blobs bajo Vitest 5 (VERIFICADO):** Unificar la ruta de blobs del reporter `blob` en `.vitest/blob/` (default v5, verificado shard-safe: `blob-<i>-<n>.json`) entre los cuatro puntos: escritura (scripts `*:ci`), upload de artifact, validación N=0 y `--merge-reports=.vitest/blob` explícito. **Eliminar el pin `outputFile.blob` de filename fijo del server** (verificado: un filename fijo NO recibe sufijo de shard → con N>1, `merge-multiple` pisaría blobs entre shards → cobertura parcial silenciosa que pasa el guard N=0). Actualizar comentarios stale "Vitest 4.1.11". Test controlado de consistencia de las cuatro puntas.
- **F1b (P1) — merge sin thresholds (VERIFICADO):** El paso de merge usará una config de merge sin `coverage.thresholds` para que `check-coverage.mjs` sea el único evaluador: hoy `vitest --merge-reports --coverage` falla con exit 1 ante cobertura parcial (verificado localmente), lo que rompería D18 (el carril diff-scoped llegaría rojo al merge antes del `--advisory`).
- **F1c (P1) — `if` de `client-coverage` (VERIFICADO):** Corregir `!cancelled() && result == 'success'` → `!cancelled() && result != 'skipped'` (spec `coverage-merge-gate` req 1 ya lo exige; el comment block del propio job lo documenta; en vivo el puente se saltea cuando los tests fallan y el paso de propagación de fallo queda como código muerto). El server ya usa `!= 'skipped'`.
- **F2 (P2):** Implementar el bridge `test-unit-client-merge` (JUnit) que ya exige `ci-test-sharding` §5: merge de evidencia/JUnit de todas las shards → un solo `junit.xml` → `dorny/test-reporter` bajo el check name existente del workspace (1 check por workspace, no N; el paso `dorny` sale de los jobs de shard).
- **F3 (P2):** Los artifacts crudos por shard **ya existen** (`coverage-<ws>-shard-1`); se amplía su retención de 3 a ≥14 días (paridad con el merged) para diagnóstico diferido.
- **F4 (P2 → verificación):** El gate bloqueante de cobertura de integración **ya está implementado** (`.coverage-policy.json` con `thresholds.server.integration` = 10% y paso `check-coverage.mjs --type integration` sin `|| true`, scope full; presencia validada por el propio guard). Residual: registrar el valor medido y confirmar que el floor cumple "medido −5%" del spec `ci-coverage-integration-thresholds`.
- **F5 (P3):** Cobertura E2E con Playwright (`page.coverage.startJSCoverage()` → `v8-to-istanbul` → lcov) + artifact `coverage-e2e` + bridge advisory con validación de presencia y merge de lcov multi-proyecto.
- **F6 (P2):** Cobertura **advisory** de los tests estrechos (`vitest.narrow.config.ts` hoy sin coverage): recolección con `reportsDirectory` propio, artifact `coverage-narrow-server` y publicación en el summary, sin bloquear.
- **F7 (P3):** Métricas de merge: duración de download, de merge y total + shard-count en el step summary del puente; merge-time/total > 20% en 3 corridas → follow-up.
- **F8 (P3):** Fallback acotado:1 reintento del paso de merge (bash) y1 reintento de descarga (composite local con dos intentos de `download-artifact`, sin dependencia de terceros), manteniendo fail-closed: si persiste → `::error::` + `exit 1`.
- **F9 (P3):** Merge de artifacts de mutación: unir `reports/mutation/shards/*.json` en un `mutation.json` consolidado (unión de mutantes, no promedio de scores) antes de baseline-check y `ci-coverage-mutation-cross`, con validación de presencia tipo N=0.
- **F10 (P3):** Evidencia flaky indexada por shard (`flaky-evidence-<ws>-shard-<i>`) + descarga por patrón en el puente con validación de presencia; nombres compatibles con el selector `startswith("flaky-evidence-")` de `flaky-weekly.yml`.

## Capabilities

### New Capabilities

- `e2e-coverage-merge-gate`: recolección de cobertura JS de los E2E Playwright (v8 → istanbul → lcov), subida como artifact por ejecución y merge/validación para que la cobertura E2E tenga un gate verificable en vez de no existir.

### Modified Capabilities

- `coverage-merge-gate`: (a) ruta de blobs consistente entre escritura/upload/validación/merge bajo el Vitest instalado, adoptando el default shard-safe `.vitest/blob/` y eliminando el pin de filename fijo (F1); (b) paso de merge sin `coverage.thresholds` para que `check-coverage.mjs` sea el único evaluador y D18 sobreviva (F1b); (c) artifacts crudos por shard con retención ≥14 días (F3); (d) métricas de duración de download/merge en el step summary (F7); (e) evidencia flaky indexada por shard y agregada por workspace, compatible con consumidores por prefijo (F10).
- `coverage-merge-gate-hardening`: el paso de merge/download SHALL tener un reintento acotado (máx. 1 por paso) ante fallo transitorio, permaneciendo fail-closed: tras agotar el reintento el job falla con `::error::` distinto, nunca publica cobertura parcial (F8).
- `ci-coverage-integration-thresholds`: los tests estrechos SHALL publicar cobertura advisory como artifact con `reportsDirectory` propio sin bloquear (F6). El gate bloqueante de integración (F4) ya cumple el spec existente — sin delta, sólo verificación.
- `coverage-mutation-testing`: los reportes de mutación per-shard SHALL fusionarse en un único `mutation.json` antes de la comparación de baseline y del cruce con cobertura, con validación de presencia equivalente al N=0 guard (F9).

Nota: F2 (merge JUnit → un check por workspace) **no genera delta**: ya está requerido textualmente por `ci-test-sharding` §5 y `ci-test-reporting` §2; es deuda de implementación y se trackea en tasks.md. Tampoco genera delta F1c (`if` de `client-coverage`): el requisito ya existe en `coverage-merge-gate` req 1 con su scenario; es defecto de implementación.

## Impact

- **CI:** `.github/workflows/ci.yml` — `client-coverage` (rutas `.vitest/blob/`, `if` corregido, retry, timing, config de merge, flaky por patrón), `server-coverage` (mismos cambios; eliminación de rutas `vitest-reports/`), jobs de shard (upload `.vitest/blob/`, flaky indexado, retención 14d, eliminación del paso `dorny`), nuevo bridge `test-unit-client-merge`, nuevo job `e2e-coverage` (advisory), paso narrow (artifact), `flaky-weekly.yml` (selector por prefijo ya compatible — verificar).
- **Scripts/config:** `apps/client/package.json` y `apps/server/package.json` (quitar flags `--outputFile.blob` del server), `apps/server/vitest.config.ts` (quitar pin `outputFile.blob`, actualizar comentarios 4.1.11→5.1.2), `apps/client/vitest.config.js` (comentarios), nuevos `vitest.merge.config.{js,ts}` en ambos workspaces (base sin `coverage.thresholds`), `vitest.narrow.config.ts` (coverage advisory), Playwright config + fixture de coverage (`e2e/`), `scripts/ci/mutation-sharding.mjs` (merge consolidado), posible script de verificación de consistencia de ruta de blob.
- **Política:** `.coverage-policy.json` (confirmación/documentación del floor `integration`, sin cambio esperado).
- **Specs tocados:** `coverage-merge-gate`, `coverage-merge-gate-hardening`, `ci-coverage-integration-thresholds`, `coverage-mutation-testing` (deltas) + nuevo `e2e-coverage-merge-gate`.
- **No toca:** lógica de TIA/selección, activación de matriz N>1 (gateada por `ci-test-sharding` con su evidencia — aquí se construyen los prerequisitos), thresholds unit ni baseline, tier local de coverage, tripwire local, integración Sonar (sigue consumiendo lcov), código de aplicación.

## Non-goals

- Activar la matriz de shards N>1 (pertenece a `ci-test-sharding` con su evidencia de wall-time; aquí se construyen los merge gates que son su prerequisito).
- Cambiar los umbrales de cobertura unit existentes ni la baseline (ratchet governance intacto).
- Reemplazar `dorny/test-reporter`, Vitest, Stryker o Playwright por alternativas.
- Modificar el tier local de coverage (`npm run test:coverage`) o el tripwire local (`local-coverage-tripwire`).
- Convertir la cobertura E2E o narrow en bloqueantes (advisory primero; promoción = follow-up medido).
- Merge de cobertura de mutación como score bloqueante absoluto (sigue el modelo baseline-regression de `coverage-mutation-testing`).
- Integración con servicios externos de cobertura (Codecov, Coveralls); seguimos con Sonar lcov + gate propio.
- Cambios de negocio o de código de aplicación (apps/client/src, apps/server/src) — solo CI, configs, scripts, e2e fixture y specs.

## Riesgos

- **F1 (alto impacto):** cambiar rutas en ci.yml sin verificar las cuatro puntas deja el mismatch activo; mitigación: decisión basada en evidencia empírica (escritura/merge verificados bajo 5.1.2) + test controlado de consistencia + verificación en los primeros CI logs tras el merge.
- **F1b:** una config de merge sin thresholds podría no heredar `reportsDirectory`/reporters si se diseña mal → el merged summary no aparecería; mitigación: el merge config extiende la base y sólo anula `coverage.thresholds`, con test local que regenera `coverage-summary.json`.
- **F1c:** con `!= 'skipped'` el puente correrá en tests rojos y su validación/merge puede fallar por artifacts incompletos — comportamiento deseado (rojo), pero el `::error::` debe distinguir "shard falló" de "artifact ausente" para no confundir diagnóstico.
- **F4:** el floor `integration` (10%) puede no ser "medido −5%"; se registra el valor medido en los artefacts del change y se propone ratchet si hay drift.
- **F5:** cobertura E2E aumenta coste de runner y puede ser inestable (timing de instrumentación); se mantiene advisory y con instrumentación opt-in por test.
- **F8:** el reintento de descarga vía composite local debe seguir el gate `zizmor (pinned-uses)` (SHA fijadas) y no enmascarar ausencia real de artifacts (la validación N=0 corre después y sigue siendo fail-closed).
- **F9:** merge de mutación per-shard puede producir score distinto al single-runner; se valida con una corrida de control antes de confiar en el consolidado.
- **F2/F3/F10** sólo aportan plenitud con N>1; hasta entonces son código dormant pero validado (se prueban con N=1 y con simulación de N=2 en los tests del change).

## Dependencias

- Vitest 5.1.2 instalado (semántica `--merge-reports`, default `.vitest/blob/`, evaluación de thresholds en merge — todo verificado empíricamente en este change).
- `actions/download-artifact` con `pattern` + `merge-multiple` (ya en uso) e `include-hidden-files: true`.
- `scripts/ci/check-coverage.mjs` con selector `--type integration` y manejo de summary ausente (exit 1) — ya implementado.
- Artefactos `coverage-integration-server` (lcov) ya subidos por el job de integración; `.coverage-policy.json` con floor `integration` ya declarado.
- `scripts/ci/mutation-sharding.mjs` y `reports/mutation/shards/` (spec `ci-coverage-mutation-cross`).
- Consumidores de evidencia flaky: `flaky-weekly.yml` (selector `startswith("flaky-evidence-")` — renombrado compatible).
- Evidencia de wall-time de `ci-test-sharding` para activar N>1 (los gates F2/F3/F10 se validan en N=1 con stubs/simulación).
- Contexto de alcance: `docs/application-context.md`.
