# Design

## Context

Verificación previa a este diseño (todo empírico, en este change):

- **Vitest 5.1.2** está instalado (PR #239, 31-dic-2026). Bajo v5 el reporter `blob` escribe en `.vitest/blob/` (N=1: `blob.json`; con `--shard=k/N`: `blob-<i>-<n>.json` — ambos verificados corriendo los scripts reales). Bajo v4 escribía en `.vitest-reports/blob.json` (log del último `client-coverage` verde, 27-dic).
- **Cadena client rota bajo v5** (cuatro puntas divergentes): escribe `.vitest/blob/` → upload `apps/client/.vitest-reports/` (ci.yml:1057) → validación `.vitest-reports/` (ci.yml:1508) → merge `npx vitest --merge-reports` (ci.yml:1518, lee `.vitest/blob/`). En un runner fresco `.vitest-reports/` no existe (gitignored) → validación `::error::`; sin blobs descargados, merge falla con ENOENT `.vitest/blob` (verificado). Último verde: 27-dic bajo v4.
- **Server consistente pero frágil**: pin `outputFile: { blob: './vitest-reports/blob.json' }` (vitest.config.ts:55) + flags en scripts + upload/validación/merge sobre `vitest-reports/` — pero **un filename fijo no recibe sufijo de shard** (verificado: dos shards → mismo `blob.json`), o sea que el patrón actual es una mina para N>1 (`merge-multiple` pisaría un blob por otro y el guard N=0 pasaría con cobertura parcial).
- **`vitest --merge-reports --coverage` evalúa `coverage.thresholds` él mismo** (verificado: exit 1 con 107 errores de glob-thresholds ante cobertura parcial). El merge CI actual (ci.yml:1516-1518) no neutraliza thresholds → en el carril diff-scoped (D18) el merge fallaría antes de `check-coverage.mjs --advisory`.
- **`client-coverage` usa `if: !cancelled() && result == 'success'`** (ci.yml:1470) — su propio comment block (1466-1469) y el spec `coverage-merge-gate` req 1 exigen `!= 'skipped'`. En vivo: cuando `test-unit-client` falla, "Client Coverage: skipped" y el paso "Propagate shard failure" (ci.yml:1569) no corre (código muerto en fallo). `server-coverage` sí usa `!= 'skipped'` (ci.yml:1588).
- **Ya implementado (sin gap):** F4 gate de integración (paso bloqueante `check-coverage.mjs --type integration` sin `|| true`, ci.yml:4060, scope full, floor en `.coverage-policy.json` = 10%, presencia validada por el guard con exit 1); F3 artifacts crudos por shard existen (`coverage-<ws>-shard-1`, retención 3d); `check-coverage.mjs` soporta `--type integration` y summary ausente.
- **Consumidores de evidencia flaky:** `flaky-weekly.yml` selecciona con `startswith("flaky-evidence-")` (compatible con renombrado indexado).
- **E2E:** `e2e/` con Playwright 1.65.1 y `v8-to-istanbul@9.3.0` ya en `e2e/package.json` (dep groundwork), sin uso de `startJSCoverage`.

Ver `proposal.md` para el por qué; los requirements viven en los deltas de `specs/`.

## Goals / Non-Goals

**Goals:**

- Restaurar y hacer shard-safe la cadena de merge de blobs bajo Vitest 5 (las cuatro puntas apuntan a `.vitest/blob/`, sin pins de filename).
- Un solo evaluador de thresholds: `check-coverage.mjs` (SSOT leyendo `vitest.config.*`), con D18 intacto.
- `client-coverage` ejecuta cuando sus tests corrieron, incluido fallo (spec req 1).
- Prerequisitos de sharding listos y validados en N=1: JUnit merge bridge, evidencia flaky indexada, cobertura cruda 14d, timing, retry acotado.
- Cobertura advisory para narrow y E2E; merge de artifacts de mutación.

**Non-Goals:**

- Activar matrices N>1 (gateada por `ci-test-sharding` con evidencia de wall-time).
- Cambiar thresholds unit, baseline, tier local o tripwire local.
- Promover narrow/E2E a bloqueantes (follow-up medido aparte).
- Tocar código de aplicación, auth, datos ni secrets (no aplica threat model más allá de no introducir permisos nuevos: todo usa el `GITHUB_TOKEN` existente con `permissions` ya declarados).

## Decisions

### D1 — Ruta de blobs: adoptar el default v5 `.vitest/blob/`, eliminar el pin del server

**Elegido:** escritura = default del reporter (sin `outputFile.blob`), upload `apps/<ws>/.vitest/blob/`, validación `.vitest/blob/`, merge con `--merge-reports=.vitest/blob` explícito. Quitar el pin `outputFile.blob` del server (config + flags de scripts) y los paths `vitest-reports/` de ci.yml.

**Alternativas consideradas:**

- _Pinar `outputFile.blob` a `.vitest-reports/blob.json` en ambos_ (primera redacción de este delta): rechazado — un filename fijo **no** recibe sufijo de shard (verificado), así que con N>1 los blobs se pisarían en `merge-multiple`; además obligaría a renombrar por shard con lógica custom.
- _Mantener `.vitest-reports/` renombrando blobs en un post-step por shard:_ rechazado — lógica custom frágil que duplica lo que el reporter ya hace solo.
- _Adoptar `vitest-reports/` (sin punto, estilo server) como canónico:_ rechazado — exigiría reescribir los requirements archivados del spec (que dicen `.vitest-reports/`) y perder `include-hidden-files` como única salvaguarda ya probada; `.vitest/` ya está en `.gitignore:102`.

**Consecuencia:** el spec se actualiza a `.vitest/blob/` (delta MODIFIED de req 2/4/6); el server migra rutas en el mismo PR que el client (write+read juntos, ver Migration Plan).

### D2 — Merge con config sin `coverage.thresholds` (único evaluador = check-coverage.mjs)

**Elegido:** nuevo `apps/client/vitest.merge.config.js` y `apps/server/vitest.merge.config.ts` que extienden la base y anulan sólo `coverage.thresholds` (objeto vacío). El paso de merge los usa: `vitest --merge-reports=.vitest/blob --coverage --config vitest.merge.config.<ext>`.

**Por qué:** verificado que el merge evalúa thresholds y devuelve exit 1 con cobertura parcial → rompería D18 (diff-scoped) y duplicaría el evaluador (vitest + check-coverage). Con thresholds anulados, `check-coverage.mjs` (que lee la config principal) es el único juez, igual en full y diff scope.

**Alternativas:**

- _Override por CLI (`--coverage.thresholds.lines=0`…):_ rechazado — no puede borrar los thresholds-glob (`src/modules/**`) heredados de la config.
- _Usar la config de merge sólo en diff-scoped:_ rechazado — dos caminos distintos, y en full seguirían habiendo dos evaluadores.
- _Quitar `--coverage` del merge:_ rechazado — sin `--coverage` no se regenera `coverage-summary.json`, que es la entrada del gate.

**Riesgo controlado:** el merge config debe heredar `coverage.reportsDirectory` (client `coverage/`, server `tests/coverage/`) y reporters (`json-summary`); se valida con un test local que regenera el summary.

### D3 — `client-coverage.if` → `!cancelled() && result != 'skipped'`

Alinea implementación con el spec req 1 y con el comment block existente. Con `!= 'skipped'` el puente corre en tests rojos: descarga (artifacts con `if: always()` ✓), valida, mergea y luego el paso "Propagate shard failure" (ya existente) emite `exit 1`. El `::error::` de validación distinguirá "artifacts ausentes tras corrida fallida" (mensaje con `result` del upstream) de "artifacts ausentes tras corrida verde" para no confundir diagnóstico. **Alternativa (mantener `== 'success'`):** rechazado — viola el spec, salta el merged report justo cuando más se necesita y deja el paso de propagación muerto.

### D4 — Retry acotado sin dependencias de terceros

- **Merge:** loop bash de2 intentos en el propio step (`for i in 1 2; do npx vitest … && break; done` + chequeo final) — trivial, sin acciones nuevas.
- **Descarga:** composite local `.github/actions/download-artifact-retry/` con dos pasos `uses: actions/download-artifact` (primero `continue-on-error: true`, segundo idéntico) y un paso final que falla con `::error::` si ambos intentos fallaron. Cumple el gate `zizmor (pinned-uses)` (SHA fijadas, sin deps nuevas).
- **Orden invariante:** validación N=0 DESPUÉS del retry — la ausencia real de artifacts falla en la validación con su mensaje propio; el retry sólo absorbe fallos transitorios de red/extract. Fail-closed preservado (F8).

**Alternativa rechazada:** acción externa de retry (p. ej. `nick-fields/retry`) — dependencia nueva + pin SHA + revisión, sin beneficio sobre el composite local.

### D5 — JUnit: bridge `test-unit-client-merge` (F2) según `ci-test-sharding` §4-5

El paso `dorny/test-reporter` sale de `test-unit-client` y pasa a un bridge de nombre fijo que descarga la evidencia por patrón (F10), fusiona el `junit.xml` de las shards (concatenación de suites con raíz común, p. ej. con script propio o `junit-merge` si se adopta) y publica **un** check con el nombre existente ("Client Unit Tests" — `ci-test-reporting` req 2: no se renombra ningún check). El bridge corre con `if: !cancelled() && needs.test-unit-client.result != 'skipped'`, publica el reporte con `if: success() || failure()` y no entra en ningún `needs` del agregador (req 4 del spec de sharding: `prebuild-tests-complete.needs` no cambia). Validado hoy con N=1 (patrón captura `…-shard-1`), dormant-ready para N=2.

**Server:** su matriz N>1 está gateada por evidencia (`ci-test-sharding` req 8: "test-unit-server SHALL remain single-runner"); con N=1 no existe el problema de checks duplicados, así que el bridge del server se construye junto con su activación de sharding (mismo spec). No es diferir un gap: el gap (N checks) no existe sin matriz.

### D6 — E2E coverage (F5): fixture opt-in + bridge advisory

- Fixture en `e2e/` que envuelve `page` con `page.coverage.startJSCoverage()`/`stopJSCoverage()` (CDP), convierte con `v8-to-istanbul@9.3.0` (ya en `e2e/package.json`) a lcov en `e2e/coverage/lcov.info`. Instrumentación opt-in por test/fixture — los tests existentes no cambian.
- Job `e2e-coverage` (nombre fijo, tras el job E2E): descarga `coverage-e2e`, valida presencia (missing → `::error::` + `exit 1` o veredicto explícito "no data produced" si la corrida no instrumentó nada), mergea lcov si hay >1 proyecto (concatenación de registros lcov; con un solo input es no-op), publica totales en el summary. **Advisory** en esta fase (no bloquea PRs); promoción = follow-up medido.

**Alternativa (no hacer nada):** rechazado por el usuario (gap F5 incluido en el change); _(cobertura E2E como gate bloqueante)_: rechazado ahora — coste/estabilidad primero, datos advisory primero.

### D7 — Mutación: merge de shards en `mutation-sharding.mjs` (F9)

Modo `--merge` del script existente: lee `reports/mutation/shards/`, valida presencia (conteo esperado vs archivos; faltante → `::error::` distinto, estilo N=0), consolida en `reports/mutation/mutation.json` **unión de mutantes** (killed+survived+noCoverage → score = killed/(total−noCoverage) según el modelo de Stryker, no promedio de scores por shard), y el pipeline (baseline-check, `ci-coverage-mutation-cross`, publicación) consume el consolidado. Sin sharding: no-op idempotente (un solo archivo → se valida y se copia/valida como consolidado).

### D8 — Narrow coverage advisory (F6)

Bloque `coverage` en `vitest.narrow.config.ts`: `reportsDirectory: './tests/coverage-narrow'`, reporters `json-summary` + `lcov`. El job narrow sube artifact `coverage-narrow-server` (`if: always()`, 14d) y publica totales etiquetados "advisory" en el summary. Sin `check-coverage.mjs` en este paso (nunca bloquea). Directorio propio → cero colisión con `tests/coverage/` (unit) y `tests/coverage-integration/`.

### D9 — Timing (F7) y retención (F3)

- Timing: marcas `date +%s%3N` alrededor de los pasos de descarga y merge en ambos puentes + `>> $GITHUB_STEP_SUMMARY` con download/merge/total/shard-count. Cálculo de `merge/total > 0.20` en3 corridas → follow-up anotado en los artefacts del change de sharding (advisory).
- Retención: `retention-days: 3` → `14` en los uploads `coverage-<ws>-shard-1` (ci.yml:1062 y ~1408), paridad con `coverage-merged-*`.

### D10 — Test controlado de consistencia de ruta (F1)

Script `scripts/ci/verify-blob-path.mjs`: corre un fixture mínimo con los flags exactos de `test:coverage:ci` (extraídos de `package.json`, no duplicados) y afirma que el blob aparece en la ruta que ci.yml valida y mergea (las cuatro puntas leídas de las fuentes: `package.json` + `ci.yml`). Se ejecuta en el job de tests (unit, ~5s) para que cualquier drift de versión o de flags falle temprano. **Por qué no un grep simple:** un grep no detecta cambios de default entre versiones de Vitest (que es exactamente lo que nos rompió).

## Risks / Trade-offs

- [Ruta cambiada en write+read en PRs distintos deja la cadena roja] → Cambios de ruta (D1) en UN SOLO PR por workspace; el server migra atómicamente (config+scripts+ci.yml); verificación post-merge en los primeros logs de CI.
- [Merge config no hereda reporters/reportsDirectory → sin summary] → D2 extiende la base; test local obligatorio (tarea) que regenera `coverage-summary.json` y lo compara con el de la config normal.
- [Con D3 el puente corre en tests rojos y su `::error::` enmascara la causa raíz] → Mensajes distintos según `needs.*.result`; el test job ya reporta su propio fallo primero.
- [Retry (D4) enmascara ausencia real] → Validación N=0 posterior al retry, con mensajes propios; el retry es máx. 1 y visible en log+summary.
- [Junit merge mal concatenado duplica o pierde tests] → Validación: suma de tests del merged == suma de los junit de shard (check numérico en el bridge); se prueba con N=1 y N=2 simulado.
- [Rename de flaky-evidence rompe consumidores] → `flaky-weekly.yml` usa `startswith` (compatible); task con grep de consumidores antes de renombrar.
- [E2E coverage inestable/flaky por CDP] → Opt-in, advisory, sin tocar veredictos de test.
- [Mutación consolidada ≠ score single-runner] → Corrida de control comparando ambos antes de confiar (task).
- [Trade-off: dos evaluadores desaparece D2 — en full ya no "falla rápido" el merge] → Aceptado: `check-coverage.mjs` falla segundos después en el mismo job, con mejor mensaje; `coverage-full-gate` (corrida normal, no merge) sigue ejerciendo la barrida nativa de vitest.

## Migration Plan

Orden de despliegue (cada línea = PR independiente y revertible; sin cambios de DB ⇒ sin expand/contract):

1. **P1 — Restaurar la cadena de blobs (F1+D1+D2+F10-upload):** quitar pin del server, unificar rutas a `.vitest/blob/` (package.json + configs + ci.yml upload/validación/merge en el mismo commit), añadir merge configs, test D10. Rollback: revert total (el client vuelve al estado rojo pre-existente, no empeora).
2. **P1 — `if` de client-coverage (F1c/D3)**: cambio de una línea + mensajes; independiente del1.
3. **P2 — Retry + timing (F8/F7/D4/D9):** composite local, loop de merge, step summary; sin cambio de comportamiento de veredicto.
4. **P2 — Flaky indexado + JUnit bridge (F10+F2/D5):** rename de artifact + patrón en consumidores + `test-unit-client-merge` con `dorny` fuera del job de shard (todo junto para no romper el check name intermedio).
5. **P2 — Retención 14d (F3)** + verificación F4 (documentar floor medido).
6. **P2 — Narrow advisory (F6/D8).**
7. **P3 — Mutación merge (F9/D7).**
8. **P3 — E2E coverage advisory (F5/D6).**

Verificación tras cada PR: `openspec validate --strict`, `npm run lint`, jobs de CI verdes (en particular `client-coverage` con sus4 pasos visibles en el log), y para los P1 una revisión explícita de los logs del puente (rutas `.vitest/blob/`, `--merge-reports=.vitest/blob`, sin evaluación de thresholds en el merge).

## Open Questions

- `actions/download-artifact@v7` ¿reintenta internamente? (Si lo hace, el primer intento del composite D4 rara vez se usará; no cambia el spec ni el diseño — se resuelve en la task de F8.)
- Herramienta de fusión de lcov multi-input para E2E (concatenación directa vs librería): decisión de implementación de la task F5, no afecta al comportamiento specificado (un solo lcov consolidado + totales publicados).
