# Change: cd-stage6-db-migrations-staging

> Estado 2026-12-11: la parte **en repo** (política expand-only, decisión ECS one-off, step de migración en
> `deploy-staging`, guard pre-merge en `db-contract` y documentación) está implementada y verificada con tests.
> Las verificaciones **runtime** (6.1/6.2) siguen bloqueadas por el sustrato AWS de C1 (workflow
> `disabled_manually`, sin RDS ni secretos `STAGING_*`). Contrato completo: `docs/ci-cd/stage-6-db-migrations.md`.

## Tasks

### 1. Expand-only policy (documentation)

- [x] 1.1 Document the expand-only policy in `docs/ci-cd/db-migrations-stage4.md` §3 (or a dedicated stage-6 doc): only additive changes (new columns, new tables, new indexes); no `DROP`/`RENAME`/`TRUNCATE`/`DROP CONSTRAINT`/`DROP INDEX` in expand phase.
  - `docs/ci-cd/stage-6-db-migrations.md` §3 (tabla permitido/prohibido) + resumen y enlace en
    `docs/ci-cd/db-migrations-stage4.md` §3.
- [x] 1.2 Document non-goals: contract phase → Stage 10 (`cd-stage10-contract-migrations`); production `migrate deploy` → Stage 10.
  - §1 (alcance) y §10 (referencias); nota en `deploy-production` del workflow.
- [x] 1.3 Cross-reference `cd-rollback` reversibility semantics (expand-only = app rollback first; migration-down only for destructive changes).
  - §9 ("Reversibilidad"): app rollback con esquema nuevo funciona; `migrate down` solo para destructivas
    aprobadas y con plan de datos (D9).
- [x] 1.4 Document that `DROP CONSTRAINT`/`DROP INDEX` are also breaking for old code (expand-only = strictly additive).
  - §3: ambos aparecen en la columna "Prohibido"; el guard los detecta (§4).

### 2. Decision record (runner vs ECS one-off)

- [x] 2.1 Create decision record citing `docs/ci-cd/aws-deploy-architecture.md:845-854` (existing ECS run-task pattern).
  - §6 con la tabla de alternativas; la sección "Database Rollback" del doc de arquitectura es el patrón
    `run-task` citado. Se cita también en §10.
- [x] 2.2 List alternatives: (A) GitHub runner → RDS (unstable IPs, SG whitelist unmaintainable), (B) ECS one-off task (recommended).
  - §6: (A) descartada, (B) elegida, (C) SSM descartada (más piezas).
- [x] 2.3 Document IAM delta: `ecs:RunTask`, `ecs:DescribeTasks`, `ecs:StopTask` + scoped `iam:PassRole` on task/execution roles (PassRole is a privilege-escalation surface — explicit, reviewed decision).
  - §7 con política mínima y condición `iam:PassedToService=ecs-tasks.amazonaws.com`; nunca `Resource: "*"`.
- [x] 2.4 Document network config: subnet IDs, migrate-task SG for `run-task --network-configuration`.
  - §7: se derivan del **servicio** con `describe-services` (subnets/SG/assignPublicIp), sin variables nuevas.
- [x] 2.5 Document task-def reuse vs dedicated migration task def (reuse with command override recommended).
  - §6: se reutiliza la revisión recién registrada con `containerOverrides.command`; una task def dedicada
    duplicaría imagen/roles/secretos.

### 3. Migrate deploy in staging flow (expand-only, staging only)

- [x] 3.1 Add ECS one-off task step in `deploy-staging` before `register-task-definition`: `aws ecs run-task` with command override `npx prisma migrate deploy`.
  - Step `Run staging DB migrations (expand-only, ECS one-off task)` en `deploy.yml`, entre `register-task-definition`
    y `update-service`. **Desviación documentada:** va _después_ de registrar (sin tráfico), no antes, porque las
    migraciones viajan dentro de la imagen nueva (§2 del doc). El invariante (código viejo nunca ve esquema
    incompatible) se mantiene. Override: `npx --no-install prisma migrate deploy`.
- [x] 3.2 Reuse the existing task definition (command override) or create a dedicated migrate task def (document choice).
  - Reutiliza la revisión recién registrada (`TASK_DEF_ARN` del step anterior). §6.
- [x] 3.3 Verify Secrets Manager injection carries `DATABASE_URL` to the one-off task (no `DATABASE_URL` in workflow env).
  - El step consulta `describe-task-definition` y exige el secret `DATABASE_URL` en el contenedor
    **`api`** (por nombre, no por índice 0); el workflow no define `DATABASE_URL` en `env`.
- [x] 3.4 Wait for task completion (`aws ecs wait tasks-stopped`) before proceeding to `update-service`.
  - `aws ecs wait tasks-stopped` + `describe-tasks` para el exit code. **Límite conocido:** la sesión
    OIDC del job es de 900 s, así que una migración de más de ~13 min agota la sesión y falla
    fail-closed (servicio intacto); documentado en §8 del doc.
- [x] 3.5 Fail the deploy if `migrate deploy` exits non-zero (service untouched → old code keeps old schema).
  - `exitCode != 0` → `::error::` + `exit 1`; el step siguiente (`update-service`) no corre.
- [x] 3.6 Scope: staging only. Production `migrate deploy` is deferred to Stage 10 (`cd-stage10-contract-migrations`).
  - Solo `deploy-staging`; `deploy-production` lleva nota explícita de que no migra (Stage 10).

### 4. Destructive-migration guard (pre-merge)

- [x] 4.1 Extend `db-contract` job (or create new job) to scan PR migration files for `DROP`/`RENAME`/`TRUNCATE`/`DROP CONSTRAINT`/`DROP INDEX`.
  - Nuevo step `Guard expand-only migrations` en el job bloqueante `db-contract`, con
    `scripts/ci/migration-expand-guard.mjs` (escanea los `migration.sql` del PR).
- [x] 4.2 Define the flag mechanism: PR label `expand-approved` + CODEOWNERS review — maintainer-gated, not author-settable.
  - Label `expand-approved` → `--allow-destructive`; la aplica un rol triage/write (un autor no puede). Gobernanza
    y auditoría en §5 del doc; el step emite `::warning` con cada operación aprobada.
- [x] 4.3 Handle false positives: dropping an object created in the same PR is expand-safe (check migration diff).
  - El guard indexa tablas/índices/constraints/columnas creados por el PR y exime los DROP sobre ellos;
    limitación (matching por nombre) documentada en §4 y cubierta por tests.
- [x] 4.4 Verify guard blocks a sample `DROP COLUMN` PR and passes an additive one.
  - `scripts/ci/migration-expand-guard.test.mjs` (19 tests): additive OK, DROP TABLE/COLUMN/INDEX/CONSTRAINT,
    TRUNCATE, RENAME, misma-PR, comentarios, CLI (exit 0/1, override) y wiring del workflow.
- [x] 4.5 Document override governance: maintainer-only, with audit trail.
  - §5 del doc (rol mínimo, warning con operaciones, label como auditoría en el PR).

### 5. Parent change coordination

- [x] 5.1 Cross-reference parent task 7.3 in `cd-aws-deploy-pipeline/tasks.md` (add pointer "implemented in cd-stage6-db-migrations-staging").
  - Añadido puntero bajo 7.3 con la opción elegida y enlace al doc.
- [x] 5.2 Reconcile with `cd-rollback` reversibility requirement (every migration reversible or explicit data plan).
  - §9 del doc: expand-only ⇒ app rollback sin revertir migraciones; `migrate down` solo destructivas con plan de
    datos (D9).
- [x] 5.3 Coordinate with `cd-observability-sentry` (both edit `deploy.yml` — merge conflict risk).
  - Sin conflicto textual con los cambios actuales de `deploy.yml` (el step nuevo vive solo en `deploy-staging`,
    entre `register-task-definition` y `update-service`); el orden a respetar es ese bloque.

### 6. Verification

- [ ] 6.1 Run `deploy.yml` end-to-end and confirm migrate log appears before `update-service`.
  - **Pendiente (runtime).** Bloqueado por C1/AWS: workflow `disabled_manually`, sin RDS ni secretos
    `STAGING_*`; además el rol OIDC necesita el IAM delta de §7.
- [ ] 6.2 Negative test: simulated failing migration aborts deploy with service untouched.
  - **Pendiente (runtime).** El fail-closed está implementado (exit code ≠ 0 → `exit 1` antes de
    `update-service`) pero la simulación requiere el sustrato AWS.
- [x] 6.3 Verify guard blocks destructive migration PR and passes additive one.
  - Cubierto por los 19 tests del guard + `actionlint` (workflow) y wiring asertado en el test.
