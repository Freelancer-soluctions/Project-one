# Mutation testing diff-scoped en PR

Change `ci-mutation-pr-diff`. Veredicto **ADVISORY**: nunca es un merge gate,
nunca es un required status check y nunca corre un full sweep en el PR. Muta
solo las líneas cambiadas del diff con `--mutate file:lines` y
`--incremental --force`; el objetivo de duración es de 3-8 min. Workflow:
`.github/workflows/mutation-pr.yml`. Owner: `platform-team`.

## 1. Extracción del diff (task 1.1)

- Trigger `pull_request` contra `main` (`opened`, `synchronize`, `reopened`,
  `ready_for_review`). Checkout con `fetch-depth: 0` (necesario para
  `git merge-base`).
- `scripts/ci/mutation-pr-diff.mjs plan` ejecuta `git merge-base
origin/<base> HEAD` y `git diff --unified=0 --no-color --no-ext-diff
<merge-base> HEAD -- apps/server`.
- El parser lee solo el lado nuevo de cada hunk (`+inicio,cantidad`), conserva
  **múltiples rangos por archivo** (multi-hunk) y fusiona rangos adyacentes o
  solapados. Archivos borrados (`+++ /dev/null`) no producen rangos.
- Scope mutable: solo los critical paths del workspace server declarados en
  `.coverage-critical-paths.json` (`apps/server/...`) que existan en el
  worktree. Docs, cliente, tests, configs y archivos server fuera del
  inventario se excluyen.
- Salida: `mutate` con patrones `file:inicio-fin` (por ejemplo
  `apps/server/src/modules/auth/service.ts:10-11`). El plan JSON incluye
  `mergeBase`, `files`, `ranges`, `mutate`, `empty`, `incrementalFile` y
  `reportFile`.

## 2. Ejecución Stryker (tasks 1.2 y 1.6)

- `.config/stryker.pr.config.mjs` reutiliza `.config/stryker.config.mjs`
  (runner Vitest, thresholds `{high:80, low:60, break:null}`) y aísla las
  rutas de reporte e incremental en `reports/mutation-pr/`.
- `run` invoca el binario de Stryker con Node (sin shell):
  `run .config/stryker.pr.config.mjs --incremental --incrementalFile
reports/mutation-pr/stryker-incremental.json --force --mutate
<patrones>`. Las rutas del diff no se interpolan en `run:` del workflow.
- **Cache aislada del nightly**: clave
  `mutation-pr-incremental-<os>-pr-<numero>-<hash>` y archivo
  `reports/mutation-pr/stryker-incremental.json`. El nightly usa
  `reports/mutation/`; no comparten clave ni ruta (evita cache poisoning).
- `--force` garantiza que todos los mutantes del rango actual se ejecuten
  aunque exista el archivo incremental.
- La step de Stryker tiene `continue-on-error: true`: un fallo de herramienta
  se reporta como `tool-failure` advisory y no bloquea el merge.

## 3. Reporte y tope de sobrevivientes (tasks 1.3 y 1.4)

- Permisos: workflow `contents: read`; job `contents: read` y
  `pull-requests: write`. Sin secretos propios; solo el `GITHUB_TOKEN`
  implícito de `actions/github-script` (SHA-pinned) para el comentario.
- `report` escribe `reports/mutation-pr/summary.md`, `comment.md` y
  `result.json`, agrega el resumen a `$GITHUB_STEP_SUMMARY` y sale 0 siempre
  (incluso con plan o reporte faltante, clasificado como `tool-failure`).
- Tope de sobrevivientes: `--max-survivors 10` (`max N`). La tabla muestra
  como máximo N sobrevivientes e indica cuántos quedaron fuera; el comentario
  del PR usa el mismo resumen con marker `<!-- ci-mutation-pr-diff -->`.
- El comentario es idempotente (actualiza si encuentra el marker) y
  best-effort (`continue-on-error: true`) porque en forks el token del PR es
  de solo lectura. El job summary sigue siendo la fuente de verdad.

## 4. Set vacío (task 1.5)

Si el diff no trae archivos mutables (solo docs/cliente/tests/config o
archivos borrados), `plan` marca `empty=true` y escribe `empty=true` en
`$GITHUB_OUTPUT`. Las steps de cache y Stryker se omiten; `report` publica
`skipped — no mutable files in PR diff (empty mutate set)` y termina con
éxito, sin error.

## 5. Comandos locales

```bash
node scripts/ci/mutation-pr-diff.mjs plan --base origin/main --head HEAD \
  --out reports/mutation-pr/plan.json
node scripts/ci/mutation-pr-diff.mjs run --plan reports/mutation-pr/plan.json
node scripts/ci/mutation-pr-diff.mjs report \
  --plan reports/mutation-pr/plan.json \
  --report reports/mutation-pr/mutation.json \
  --max-survivors 10 --github-summary
node scripts/ci/mutation-pr-diff.mjs verify
```

Exit codes: 0 OK / reporte advisory; 1 fallo de plan/run/verify; 2 uso o IO.

## 6. Verificación (tasks 2.1-2.3)

- `scripts/ci/mutation-pr-diff.test.mjs` cubre parseo multi-hunk, archivos
  nuevos/borrados, filtrado de scope, merge-base, args de Stryker, cache
  aislada, set vacío, tope de sobrevivientes, tool-failure advisory, CLI y
  `verify` fail-closed.
- `node scripts/ci/mutation-pr-diff.mjs verify` valida workflow, permisos,
  `fetch-depth: 0`, cache aislada, config PR, tope, comentario, docs,
  trazabilidad, marker del pipeline y `.github/zizmor.yml`.
- **Task 2.3 (duración 3-8 min en staging PR): pendiente** — requiere un PR
  real en staging y medir el tiempo de la corrida; no se ejecutó en este
  entorno (`unverified`). El job fija `timeout-minutes: 15` como techo.
