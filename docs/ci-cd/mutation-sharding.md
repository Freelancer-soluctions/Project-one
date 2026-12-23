# Mutation testing — sharding opcional del full sweep

Change `ci-mutation-sharding`. Veredicto **ADVISORY**: el sharding es opcional y
**opt-in**. Solo se activa con más de 1 shard si el piloto
(`ci-mutation-testing` task 1.11) demuestra que el runtime del full sweep supera
el presupuesto. Por defecto la matriz tiene **1 shard**, equivalente al
comportamiento actual del nightly (`coverage-mutation-nightly.yml`). No es un
merge gate. Owner: `platform-team`.

## 1. Condicional (task 1.1)

- El plan y la matriz están implementados, pero el default es `DEFAULT_SHARDS =
1` y el workflow usa el fallback `1` (`inputs.shards || vars.MUTATION_SHARDS ||
'1'`).
- Para activar el paralelismo: `workflow_dispatch` con `shards > 1` o definir la
  variable de repositorio `MUTATION_SHARDS`. **Pendiente** de la medición del
  piloto 1.11 (no ejecutada en este entorno, `unverified`).
- Presupuesto: cada shard extra multiplica el peor caso de minutos por corrida
  (`300 min` por shard). Con 1 shard el presupuesto cross-stage de
  `coverage-mutation-nightly` no cambia (`300 × 30 = 9000 min/mes`). Antes de
  activar N shards, revisar el presupuesto y el límite cross-stage
  (`ci-budget-cross-stage`).

## 2. Plan de shards y matriz (task 1.2)

- `scripts/ci/mutation-sharding.mjs plan --shards <n>` lee los critical paths
  del workspace server desde `.coverage-critical-paths.json` (misma fuente que
  `.config/stryker.config.mjs`), los ordena y los reparte en round-robin entre
  shards balanceados (sin duplicados; si `shards > ficheros`, se ajusta al
  número de ficheros).
- Cada shard expone patrones `--mutate file:start-end` en formato
  `apps/server/<path>:1-<ultima-linea>` (rango completo del fichero).
- `--github-output` escribe `matrix={"include":[{"shard":1,"shardCount":N},...]}`
  en una sola línea y `shards=N`. El workflow publica `outputs.matrix` y el job
  de matriz lo consume con `matrix: ${{ fromJSON(needs.shard-plan.outputs.matrix) }}`.
- Job `shard-plan` (`timeout-minutes: 5`): preflight (skip/force-full de
  `ci-mutation-testing`) + planificación, sin secretos. Trigger `schedule`
  (cron `17 2 * * *`, cambio `ci-mutation-testing`) y `workflow_dispatch`
  (inputs `shards` y `force`).

## 3. Sharding paralelo (task 1.3)

- Job `mutation-shard` con `strategy.fail-fast: false` y
  `timeout-minutes: 300` por shard. Cada job hace checkout y `setup-monorepo`,
  y ejecuta `scripts/ci/mutation-sharding.mjs run --shard N --shards N
--config .config/stryker.config.mjs --report-dir
reports/mutation/shards/shard-N`.
- `run` calcula el plan determinista, valida el índice del shard, genera una
  config de Stryker derivada de `.config/stryker.config.mjs` e importada por URL
  absoluta, con `jsonReporter`/`htmlReporter` aislados en el directorio del
  shard. Lanza Stryker con `node <stryker.js> run <config> --mutate
file:start-end,...` (spawn sin shell; `--mutate file:start-end` según
  ADR-001).
- La step de Stryker tiene `continue-on-error: true`: un fallo de herramienta no
  tumba el job; su reporte faltante lo detecta el merge fail-closed. Cada shard
  sube su reporte como artifact `mutation-shard-<n>` (retención 14 días).

## 4. Merge custom de reportes JSON (task 1.4)

Stryker no tiene comando oficial de merge (ADR-002), por eso el merge es custom
y **fail-closed** (`scripts/ci/mutation-sharding.mjs merge`):

- Job `mutation-merge` (`needs: [shard-plan, mutation-shard]`, `if: always()`,
  `timeout-minutes: 15`) descarga todos los artifacts `mutation-shard-*` con
  `pattern` + `merge-multiple: true` en `reports/mutation/shards/`.
- El script espera `shard-1..shard-N` (`N = outputs.shards`). Si falta un
  reporte, el JSON es inválido o no tiene `files` objeto, el merge es
  **incompleto**: no escribe `reports/mutation/mutation.json`, borra un output
  viejo si existe y devuelve exit 1 con resumen `Not a regression`.
- Si un fichero aparece en más de un shard, también falla en cerrado (evita
  doble conteo de mutantes).
- Si todos los shards son válidos y disjuntos, combina `files` (claves
  ordenadas), conserva `schemaVersion`, `projectRoot` y `thresholds`, añade
  metadatos `sharding` y escribe el reporte merged en
  `reports/mutation/mutation.json` y un resumen en
  `reports/mutation/shard-merge-summary.md` (+ `$GITHUB_STEP_SUMMARY`).
- Después corre `npm run mutation:baseline` con `if: always()` sobre el reporte
  merged. Un merge incompleto no deja reporte: `mutation-baseline.mjs` lo
  clasifica como **tool-failure** ("tool did not produce results"), que **no es
  una regresión** de mutation score. El artifact combinado `mutation-report` se
  publica con `if: always()` (retención 14 días).
- El heartbeat `dead-man-ping` depende de todos los jobs (`shard-plan`,
  `mutation-dry-run`, `mutation-shard`, `mutation-merge`, `record-last-run`) y
  sigue emitiendo el ping al completar o al hacer skip (change
  `ci-stage11-dead-man-switch` + `ci-mutation-testing`).

## 5. Comandos locales

```bash
node scripts/ci/mutation-sharding.mjs plan --shards 2 \
  --out reports/mutation/shards-plan.json
node scripts/ci/mutation-sharding.mjs run --shard 1 --shards 2
node scripts/ci/mutation-sharding.mjs merge --shards 2 \
  --shards-dir reports/mutation/shards \
  --out reports/mutation/mutation.json
node scripts/ci/mutation-sharding.mjs verify
```

Exit codes: 0 OK / merge completo / verify PASS; 1 merge incompleto / fallo de
Stryker / verify FAIL; 2 uso o IO inválido.

## 6. Verificación (tasks 2.1-2.3)

- `scripts/ci/mutation-sharding.test.mjs` cubre carga del inventario, validación
  de shards, plan balanceado, patrones `file:1-fin`, matriz `fromJSON`, args
  `--mutate`, config aislada por shard, spawn de Stryker, merge completo, merge
  incompleto (shard faltante, JSON inválido, fichero duplicado), CLI y `verify`
  fail-closed.
- `node scripts/ci/mutation-sharding.mjs verify` valida workflow (triggers,
  `fromJSON`, artifacts, merge + baseline, heartbeat `needs`), default opt-in 1
  shard, docs, trazabilidad y marker del pipeline.
- **Task 2.3 (validar sharding + merge en staging): pendiente** — requiere una
  corrida real en staging con `shards > 1`; no se ejecutó en este entorno
  (`unverified`).
- Marca `ci-mutation-sharding [ADVISORY] (exists)` en
  `docs/ci-cd/ci-cd-pipeline-empresarial.md` §23.3.
