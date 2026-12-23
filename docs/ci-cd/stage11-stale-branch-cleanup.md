# Stage 11 — Stale Branch Cleanup

Change `ci-stage11-stale-branch-cleanup`. **ADVISORY**: higiene best-effort, sin
merge gate (excluido de los agregadores `stage11-monitoring` /
`stage11-complete`; workflow programado separado).

## 1. Regla

Limpia ramas inactivas más de 30 días vía API de GitHub (`DELETE
/repos/{owner}/{repo}/git/refs/heads/{branch}`, equivalente a `gh api -X DELETE`):

- **Nunca se borran**:
  - la rama por defecto;
  - ramas protegidas: flag `protected` de branch protection clásica y cualquier
    rama cubierta por un ruleset activo (`conditions.ref_name` include/exclude;
    `~DEFAULT_BRANCH` y `~ALL`);
  - ramas de release (`release/*`, `releases/*`, `vX.Y.Z`);
  - ramas con PR abierto.
- **Inactividad > 30 días** (`inactive_days`, default 30): se mide por la fecha
  del último commit. Exactamente 30 días NO es obsoleta (límite estricto).
- **Dry-run primero**: el borrado real exige `apply=true` en `workflow_dispatch`.
- **Tope por corrida**: `max_delete` (default 10, las más antiguas primero).
- **Auditoría y notificación**: Step Summary siempre; issue deduplicado con
  label `branch-cleanup` cuando hay borrados reales.
- **Setting "Automatically delete head branches"**: job manual
  `enable_auto_delete=true` que verifica y activa `delete_branch_on_merge` con
  un token admin-capable y reporta si algún ruleset activo con regla `deletion`
  puede bloquear el borrado de ramas head no-default.
- **Fail-closed**: sin ramas enumerables, sin rama por defecto resoluble, con
  listas malformadas o errores de API el job falla. Un fallo de borrado se
  reporta y hace fallar el job (exit 1).
- **Restauración**: GitHub permite restaurar una rama borrada desde la UI/API si
  se conoce el SHA (90 días en el PR asociado).

## 2. Workflow

`.github/workflows/stale-branch-cleanup.yml`:

- `schedule` semanal (`0 7 * * 0`, domingo 07:00 UTC) + `workflow_dispatch`
  (`apply`, `inactive_days`, `max_delete`, `enable_auto_delete`). ~5 min/run
  ≈ 20 min/mes.
- Job `stale-branch-cleanup`:
  - `harden-runner`, `checkout` (`fetch-depth: 0`, `persist-credentials:
false`), permisos job-level `contents: write` (DELETE refs, solo en apply)
    e `issues: write` (notificación).
  - Recoge ramas y fechas con `git for-each-ref refs/remotes/origin`; protegidas
    con `gh api .../branches`; rulesets activos con `gh api .../rulesets` (+
    detalle por id); PRs abiertos con `gh api .../pulls?state=open`; y
    `default_branch` del repo.
  - Ejecuta `scripts/ci/stale-branch-cleanup.mjs` en dry-run (default) o
    `--apply` solo si `apply=true`.
  - Publica Step Summary con seleccionadas/borradas/fallos; abre o comenta el
    issue `[stale-branch-cleanup] Deleted branches` (label `branch-cleanup`) si
    hay borrados.
  - Sube `evidence-stale-branch-cleanup-<run_id>` (`if: always()`, 90 días) con
    `cleanup-report.json`, `protected-branches.json`, `open-prs.json`,
    `rulesets.json` y `default-branch.txt`.
- Job `auto-delete-setting` (solo `workflow_dispatch` con
  `enable_auto_delete=true`): usa `secrets.RULESET_ADMIN_TOKEN ||
secrets.IMMUTABLE_RELEASES_TOKEN` (`GITHUB_TOKEN` no puede recibir
  `administration`) y ejecuta `--enable-auto-delete --apply`; sube
  `evidence-auto-delete-setting-<run_id>` (90 días).

## 3. Script

`scripts/ci/stale-branch-cleanup.mjs`:

- `isReleaseBranch`, `isStale`: clasificación de ramas y umbral estricto > N
  días.
- `rulesetMatchesBranch` / `collectProtectedBranches`: rama por defecto,
  protección clásica y rulesets activos (include/exclude).
- `rulesetsBlockingHeadDeletion`: rulesets activos con regla `deletion` que
  cubren ramas distintas de la default.
- `planCleanup({ branches, defaultBranch, protectedBranches, openPrBranches,
rulesets, inactiveDays, maxDelete, now })`: candidatas ordenadas por
  antigüedad, tope (`toDelete`, `overflow`, `capped`) y motivos de omisión
  (`default-branch`, `protected`, `open-pr`, `release-branch`,
  `within-threshold`, `unknown-age`, `duplicate-branch`, `invalid-name`).
- `branchRefUrl` / `createBranchDeleter`: cliente `DELETE` de la API de GitHub
  (codifica la rama por segmento y conserva `/`).
- `executeCleanup({ plan, deleteBranch, apply })`: dry-run sin llamadas; apply
  borra cada rama y reporta los fallos sin ocultarlos.
- `enableAutoDeleteSetting({ repo, token, apply })`: GET repo + rulesets, PATCH
  `delete_branch_on_merge=true` solo con apply; estado `already-enabled` /
  `would-enable` / `enabled` y `blockedByRulesets`.
- CLI: `--branches <file> [--protected <file>] [--rulesets <file>]
[--open-prs <file>] --default-branch <name> [--inactive-days 30] [--max-delete
10] [--repo owner/name] [--apply] [--now ISO]`; y `--enable-auto-delete --repo
<owner/name> [--apply]`. Reporte JSON en stdout; exit 1 si algún borrado falla
  o hay error de uso/guard.

## 4. Pruebas

`scripts/ci/stale-branch-cleanup.test.mjs`: umbral 30 días (estricto), ramas
release, matching de rulesets (include/exclude, `~DEFAULT_BRANCH`, `~ALL`),
ramas protegidas, rulesets que bloquean auto-delete, plan (exclusiones, tope,
más antiguas primero, duplicados, epoch, fail-closed), URLs/encoding de refs,
cliente `DELETE`, ejecución (dry-run sin borrados, apply, fallos sin ocultar),
setting auto-delete (dry-run/apply/already-enabled/rulesets bloqueantes/
fail-closed) y wiring del workflow (cron semanal, dry-run por defecto,
exclusiones, notificación por issue + Step Summary, job manual auto-delete,
permisos mínimos, actions fijadas por SHA, artifact 90 días).

## 5. Activación (tasks 1.1 y 2.3; pendiente)

Estado actual del repo: `delete_branch_on_merge=false` (ver
`docs/CONTEXT-CICD.md` §3). La activación real requiere credenciales y no se
ejecutó en este entorno.

1. **Setting auto-delete head branches** (task 1.1): requiere un token admin
   (Administration: write) en `RULESET_ADMIN_TOKEN` o
   `IMMUTABLE_RELEASES_TOKEN`. Ejecutar `workflow_dispatch` con
   `enable_auto_delete=true` o en local:

   ```bash
   GH_TOKEN=<admin-token> node scripts/ci/stale-branch-cleanup.mjs \
     --enable-auto-delete --repo <owner>/<repo> --apply
   ```

   El reporte indica `status: enabled` y `blockedByRulesets` (rulesets con regla
   `deletion` que pueden bloquear el auto-delete de ramas head). Si algún
   ruleset bloquea, documentar el estado (la task 1.1 acepta "enabled or blocked
   status documented").

2. **Dry-run real** (task 2.3): `workflow_dispatch` sin `apply` (default
   dry-run). Revisar `cleanup-report.json` (`toDelete`, `skipped`).
3. **Activar borrado** (operación): `workflow_dispatch` con `apply=true`
   (mantener `max_delete` bajo al inicio). El issue de ramas borradas y el Step
   Summary quedan como auditoría.
