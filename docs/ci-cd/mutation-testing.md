# Mutation testing nocturno (StrykerJS)

Change `ci-mutation-testing`. Veredicto **BLOCKING por regresión de baseline**:
nunca es merge gate y nunca corre full sweep en PR (el diff-scoped advisory vive
en `mutation-pr.yml`). Owner: `platform-team`. Doc relacionada:
`docs/ci-cd/mutation-sharding.md`.

## 1. Cadencia y detección de commits (tasks 1.1, 1.2)

- Cron fijado a **`17 2 * * *` (02:17 UTC)**: minuto no redondo, separado del
  top-of-hour y de la ventana del nightly full-suite (`02:17` es la migración
  planificada en `design.md`).
- Preflight `scripts/ci/mutation-nightly.mjs plan` lee el SHA del último run
  cacheado en `.cache/mutation/last-run-sha`.
- Si no hay SHA válido (primer run o cache miss) o el SHA es inválido: full run
  (`no-last-run-sha` / `invalid-last-run-sha`), nunca skip inseguro.
- Si el SHA coincide con `HEAD` y no es domingo ni `force`: **skip** sin coste
  (`no-new-commits`).
- La cache del SHA se restaura con `actions/cache/restore` en `shard-plan` y se
  guarda con `actions/cache/save` en `record-last-run` **solo** cuando el run
  termina en verde (`merge` + `baseline` exit 0). Un run fallido o una
  regresión no marcan el commit como procesado.
- El skip no deja el workflow mudo: `dead-man-ping` depende de todos los jobs y
  usa `if: always() && github.event_name == 'schedule'`, así que **también pinga
  en skip** (task 1.10). El secreto es
  `HEALTHCHECKS_PING_URL_COVERAGE_MUTATION_NIGHTLY`; si no está configurado se
  emite un warning y el step termina 0 (provisioning externo pendiente).

## 2. Full-force: domingo, dispatch e invalidación (tasks 1.3, 1.4)

`derivePreflight()` decide full run (`--incremental --force`) en este orden:

1. `workflow_dispatch` con `force: true` → `manual-force`.
2. Domingo UTC → `weekly-sunday` (aunque no haya commits nuevos, para evitar
   drift del incremental).
3. Cambios invalidantes entre `last-run-sha..HEAD`, detectados con
   `git diff --name-only <last-run-sha>..HEAD`:

| Trigger          | Rutas                                                               |
| ---------------- | ------------------------------------------------------------------- |
| `lockfile`       | `package-lock.json`, `npm-shrinkwrap.json` (también por workspace)  |
| `stryker-config` | `.config/stryker.config.mjs`, `.config/stryker.pr.config.mjs`       |
| `vitest-config`  | `apps/server/vitest.mutation.config.ts`, `config/vitest/*`          |
| `vitest-version` | `package.json`, `apps/server/package.json`                          |
| `quarantine`     | `.github/flaky-quarantine.yml`, `scripts/ci/quarantine-exclude.mjs` |

- Si `git diff` falla (SHA no presente tras force-push, etc.) se fuerza full
  run (`git-diff-failed`), nunca se asume incremental.
- Si hay commits nuevos sin invalidación: run incremental (`new-commits`).

## 3. Scope, exclusiones y quarantine (tasks 1.5, 1.6)

- `.config/stryker.config.mjs` deriva `mutate` de
  `.coverage-critical-paths.json` (workspace server) y filtra con
  `EXCLUDED_SCOPE_PATTERNS`: directorios `generated`/`openapi`/`prisma`,
  ficheros `*.test.*`/`*.spec.*` y `*.config.*`. El inventario actual tiene 0
  rutas generadas; el filtro es el guard fail-closed para el futuro.
- Ruido excluido con `mutator.excludedMutations`: `StringLiteral`,
  `ObjectLiteral`, `ArrayDeclaration`, `BlockStatement`.
- `coverageAnalysis: 'off'` se mantiene deliberadamente (ADR-005): los módulos
  críticos coverage-exempt no tienen tests que los importen directamente;
  `perTest` los marcaría `NoCoverage` y generaría una regresión espuria.
- Thresholds `{high: 80, low: 60, break: null}`: nunca falla por score absoluto.
- Quarantine (Stage 4): `scripts/ci/quarantine-exclude.mjs` exporta
  `readQuarantineEntries` + `mutationExcludeGlobs`. `mutation-sharding.mjs`
  resuelve las exclusiones y las pasa por `MUTATION_QUARANTINE_EXCLUDES` (JSON)
  a Stryker y al dry-run; `apps/server/vitest.mutation.config.ts` las aplica a
  `test.exclude`. Un fichero de quarantine mal formado falla cerrado.

## 4. Incremental cache y dry run (tasks 1.7, 1.8)

- `stryker.config.mjs`: `incremental: true` e
  `incrementalFile: 'reports/mutation/stryker-incremental.json'`.
- Job `mutation-shard`: `actions/cache` restaura y guarda
  `reports/mutation/stryker-incremental.json` con key aislada por shard
  (`mutation-incremental-<os>-shard-<n>-<hash>`) y `restore-keys`; no comparte
  cache con `mutation-pr.yml`.
- `mutation-sharding.mjs run` lanza Stryker con `--incremental
--incrementalFile <file>` y añade `--force` solo si `FORCE_FULL=true`.
- Job `mutation-dry-run` (gate obligatorio antes de los shards):
  1. suite unitaria del server con las exclusiones de quarantine
     (`npm run test:unit --workspace=apps/server -- ...`);
  2. Stryker `--dryRunOnly` vía `mutation-sharding.mjs dry-run`.
     Si el dry run falla, los shards no corren (`needs.mutation-dry-run.result ==
'success'`); el merge fail-closed clasifica el run como tool-failure.

## 5. Baseline, re-record y alerting (tasks 1.9, 1.12)

- `scripts/ci/mutation-baseline.mjs` mantiene el ciclo de vida: `record`
  (baseline `unrecorded`/ausente), `pass`, `pass-raise`, `regress`, `corrupt`,
  `no-mutants`, `tool-failure`, y añade **`re-record`**.
- **Score definition** (`computeScoreDefinition`): hash SHA-256 de thresholds,
  `coverageAnalysis`, scope `mutate`, `mutator.excludedMutations`, runner y
  config Vitest. El baseline propuesto guarda `scoreDefinition`; si un baseline
  grabado tiene un hash distinto, el veredicto es `re-record` (exit 1) y se
  escribe `reports/mutation/stryker-baseline.proposed.json`. El workflow nunca
  commitea: un PR revisado actualiza `.config/stryker-baseline.json` (ADR-005).
- **Alertas con canales distintos** (`classifyMutationAlert`):
  - `mutation-score-drop` (`regress`): regresión de score.
  - `mutation-tool-failure` (`tool-failure`, `corrupt`, `no-mutants`): fallo de
    herramienta/runner/timeout, nunca reportado como regresión.
  - `mutation-baseline-rerecord` (`re-record`): definición del score cambió.
- El job `mutation-merge` escribe `reports/mutation/alert.json` y
  `reports/mutation/alert.md`, y el step `Route mutation alert (distinct
channel)` crea/comenta un issue de GitHub con el label del canal (dedup por
  issue abierto). El enrutado a Slack/PagerDuty de Stage 11 queda **pendiente**
  de infraestructura externa; el canal GitHub + artifact + job summary es la
  implementación local verificable.
- **Triage con owner**: `triageSurvivors()` cruza cada survivor con
  `.coverage-critical-paths.json` (owner por fichero crítico; fallback
  `@Freelancer-soluctions/backend-team`). El resumen añade la columna `Owner` y
  una tabla `Triage by owner`; `alert.md` repite la tabla para el issue.

## 6. Heartbeat y dead-man's switch (task 1.10)

`dead-man-ping` tiene `needs: [shard-plan, mutation-dry-run, mutation-shard,
mutation-merge, record-last-run]` e `if: always() && github.event_name ==
'schedule'`. Pinga al completar y al hacer skip; el script `verify` de Stage 11
sigue pasando. La alerta de ping ausente vive en Healthchecks.io (provisioning
pendiente del change `ci-stage11-dead-man-switch`).

## 7. Comandos locales y verificación

```bash
npm run mutation:dry-run
npm run mutation:test
npm run mutation:baseline
node scripts/ci/mutation-nightly.mjs plan --help
node scripts/ci/mutation-nightly.mjs verify
node scripts/ci/mutation-sharding.mjs verify
node scripts/ci/dead-man-switch.mjs verify
```

- **Piloto de runtime (task 1.11): pendiente** — requiere una corrida real del
  full sweep (no ejecutada en este entorno); el presupuesto sigue asumiendo 1
  shard (300 min por corrida, `9000 min/mes`) y el sharding >1 permanece
  opt-in hasta medir el piloto.
- **Validación del nightly en staging (task 2.3): pendiente** — requiere una
  corrida programada real en GitHub Actions (no disponible localmente).
  Verificados offline: unit tests de `mutation-nightly`, `mutation-sharding`,
  `mutation-baseline`, `quarantine-exclude`; `verify` de mutation nightly,
  sharding y dead-man; lint/actionlint/yamllint/zizmor y OpenSpec strict.
