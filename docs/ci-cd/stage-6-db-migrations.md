# Stage 6 — Migraciones de base de datos en staging (fase expand)

> Change: `openspec/changes/cd-stage6-db-migrations-staging/`.
> Implementación: `.github/workflows/deploy.yml` (job `deploy-staging`) y
> `scripts/ci/migration-expand-guard.mjs` (job `db-contract`).

## 1. Alcance

Stage 6 ejecuta la fase **expand** (aditiva) de las migraciones Prisma contra la RDS de
**staging**, antes de que el código nuevo reciba tráfico. La fase **contract** (destructiva)
y las migraciones de **producción** son Stage 10
(`cd-stage10-contract-migrations`); Stage 6 no las toca.

> **Producción:** la fase EXPAND se ejecuta en el DEPLOY box de Stage 10 (§14.9 del pipeline
> empresarial) sobre la RDS de producción, con el mismo invariante expand-only. El CONTRACT
> (destructivo) es un release posterior y separado (`cd-stage10-contract-migrations`), solo tras
> rollout al 100%, ventana de rollback vencida y snapshot verificado.

## 2. Orden del deploy (por qué importa)

```text
register-task-definition   →  migrate (one-off task)  →  update-service  →  wait services-stable
```

1. `register-task-definition` crea una revisión con la imagen nueva **sin cambiar tráfico**
   (el servicio sigue sirviendo la revisión anterior).
2. `migrate` corre `prisma migrate deploy` en un **task one-off** de esa misma revisión: misma
   imagen, mismo `DATABASE_URL` (inyectado por Secrets Manager), misma red que el servicio.
3. Si la migración termina con `exitCode != 0`, el job falla **antes** de `update-service`: el
   código viejo sigue corriendo con el esquema viejo.
4. `update-service` promueve la revisión nueva.

Entre (2) y (4) convive el **código viejo** con el **esquema nuevo**. Ese es el motivo de la
política expand-only (§3): si la migración elimina o renombra algo que el código viejo usa, la
ventana de convivencia rompe el servicio aunque el código nuevo sea correcto.

> La tarea original (3.1) pedía migrar _antes_ de `register-task-definition`. No es posible:
> `prisma migrate deploy` necesita los ficheros de migración, que viajan **dentro de la imagen
> nueva**. Por eso el orden es registrar (sin tráfico) → migrar → actualizar. El invariante que
> importa —código viejo nunca ve un esquema incompatible— se mantiene.

## 3. Política expand-only

Una migración del PR es expand-safe si es **estrictamente aditiva**:

| Permitido                                     | Prohibido (rompe el código viejo)                |
| --------------------------------------------- | ------------------------------------------------ |
| `CREATE TABLE`                                | `DROP TABLE`                                     |
| `ALTER TABLE … ADD COLUMN` (nullable/default) | `ALTER TABLE … DROP COLUMN`                      |
| `CREATE INDEX`                                | `DROP INDEX`                                     |
| `ADD CONSTRAINT`                              | `DROP CONSTRAINT`                                |
| Nuevas columnas con backfill idempotente      | `RENAME` (tabla o columna)                       |
|                                               | `TRUNCATE`                                       |
|                                               | `DROP SCHEMA`/`SET NOT NULL` sin backfill previo |

**Excepción:** borrar un objeto **creado en el mismo PR** es expand-safe (el código viejo nunca
lo vio). El guard lo detecta y lo permite (`waived`), dejando registro en el log.

## 4. Guard pre-merge

`scripts/ci/migration-expand-guard.mjs` corre en el job bloqueante `db-contract`
(`.github/workflows/ci.yml`), solo en `pull_request` con cambios en el workspace server:

```bash
node scripts/ci/migration-expand-guard.mjs --base origin/<base_ref>
# exit 0 → sin operaciones destructivas (o waiver)
# exit 1 → violaciones (imprime fichero:línea, tipo y snippet)
```

- Enumera los `migration.sql` añadidos/modificados (`git diff --diff-filter=ACMR base...HEAD`).
- Ignora comentarios SQL (`--`, `/* */`), que no se ejecutan.
- Construye el conjunto de objetos creados por el PR (tablas, índices, constraints, columnas) y
  solo entonces evalúa los `DROP`/`RENAME`/`TRUNCATE`.
- Tests: `scripts/ci/migration-expand-guard.test.mjs` (19: additive, destructivo, misma-PR, líneas,
  CLI y wiring del workflow).

**Límite conocido:** el guard solo evalúa `migration.sql` **añadidos o modificados**
(`--diff-filter=ACMR`). Borrar un fichero de migración en el PR no lo marca; ese caso lo detecta el
propio `prisma migrate deploy` (`_prisma_migrations` tiene la fila y falta el fichero → falla
fail-closed antes de `update-service`) o el diff de esquema del job `db-contract`.

**Falsos positivos conocidos:** si un PR elimina una columna que se llama igual que otra añadida
en otro punto del mismo PR, el guard lo considera seguro (el matching es por nombre, no por
AST completo). La revisión humana del PR sigue siendo el criterio final.

## 5. Override (mantenedor)

La label `expand-approved` en el PR desactiva el guard:

- La aplica alguien con rol **triage** o **write** en el repo; el autor del PR no puede
  auto-aplicársela.
- El step imprime `::warning` con cada operación aprobada, y la label queda como auditoría en el
  PR (quién, cuándo).
- El step nunca se salta: `--allow-destructive` solo relaja el veredicto, no oculta las
  operaciones.

Cuando la operación destructiva se ejecuta (deploy), el rollback de la app **no** recupera datos:
ver §7.

## 6. Decisión: ECS one-off task vs runner

| Alternativa                                  | Veredicto                                                                                |
| -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| (A) Runner de GitHub → RDS                   | Descartada: las IPs del runner son efímeras; whitelistear el SG de RDS es inmantenible.  |
| (B) **ECS one-off task (elegida)**           | Misma red/SG que el servicio, misma task definition, `DATABASE_URL` por Secrets Manager. |
| (C) SSM Session Manager contra el contenedor | Requiere SSM agent + plugin; más piezas para el mismo resultado.                         |

Reutilizamos la **task definition recién registrada** con `containerOverrides.command`, en vez de
una task definition dedicada: hereda imagen, roles, secretos y red del servicio, y no hay una
segunda definición que mantener sincronizada.

El task one-off hereda el `healthCheck` del contenedor (`curl /health`), que no aplica a un proceso de
migración: ECS puede marcarlo `UNHEALTHY` mientras corre, pero el veredicto lo da el `exitCode` del
contenedor. `aws ecs wait tasks-stopped` no se ve afectado.

El CLI `prisma` está disponible en la imagen de runtime: `@prisma/client` declara `prisma` como
**peer opcional**, así que `npm prune --omit=dev` lo conserva (verificado con
`npm prune --omit=dev --dry-run`, que elimina `@prisma/language-server`/`@prisma/config` pero no
`prisma`). El comando es `npx --no-install prisma migrate deploy`: si el CLI no estuviera,
fallaría en lugar de descargarlo de la red.

## 7. IAM y red

El rol OIDC del deploy necesita, además de lo actual:

```json
{
  "Effect": "Allow",
  "Action": ["ecs:RunTask", "ecs:DescribeTasks", "ecs:StopTask"],
  "Resource": "*"
}
```

`ecs:RunTask` sobre una task definition con roles exige `iam:PassRole`:

```json
{
  "Effect": "Allow",
  "Action": "iam:PassRole",
  "Resource": ["<STAGING_TASK_EXECUTION_ROLE_ARN>", "<STAGING_TASK_ROLE_ARN>"],
  "Condition": {
    "StringEquals": { "iam:PassedToService": "ecs-tasks.amazonaws.com" }
  }
}
```

El `"Resource": "*"` del bloque de `ecs:*` es el mínimo (las acciones de `run-task` admiten
condición por cluster/task-definition, pero el rol ya opera todo el cluster de staging).
`iam:PassRole` es una superficie de escalada de privilegios: se limita a **esos dos roles** y a
`iam:PassedToService=ecs-tasks.amazonaws.com`. **PassRole nunca usa `Resource: "*"`.**

Red: el step deriva `subnets`, `securityGroups` y `assignPublicIp` del **servicio** ECS
(`describe-services`), no de variables nuevas. El SG del servicio es el que RDS ya acepta; las
IPs del runner no intervienen.

## 8. Verificación

En el deploy (automático):

- `HAS_DB`: la task definition inyecta `DATABASE_URL` desde Secrets Manager (si no, falla).
- `exitCode == 0` del one-off task (si no, falla antes de `update-service`).

**Límite conocido:** la sesión OIDC del job `deploy-staging` es de **900 s**
(`role-duration-seconds`). `aws ecs wait tasks-stopped` (hasta 40 × 15 s) puede agotarla antes de
terminar una migración larga: el job falla con error de credenciales y el servicio **no** se
actualiza (fail-closed, mismo resultado que un exit code distinto de cero, pero con mensaje menos
claro). Si una migración necesita más de ~13 min, sube `role-duration-seconds` (hasta el
`MaxSessionDuration` del rol) o muévela fuera del deploy.

Manual, tras un deploy real:

```bash
aws ecs list-tasks --cluster project-one-staging --service api --desired-status STOPPED \
  --query 'taskArns[]' --output text   # tasks one-off de migración
aws logs tail /ecs/project-one-staging --since 1h --filter-pattern "migrate"
```

Tareas `6.1`/`6.2` del change (run end-to-end y migración fallida simulada) siguen **bloqueadas**
por el sustrato AWS de C1 (workflow `disabled_manually`, sin RDS ni secretos `STAGING_*`). El
guard pre-merge sí está verificado con tests (`6.3`).

## 9. Reversibilidad (cd-rollback)

- **Expand-only** ⇒ el rollback de la aplicación (revision anterior) funciona con el esquema
  nuevo: no hay que revertir migraciones para volver al código anterior.
- `migrate down` solo se considera para operaciones **destructivas** aprobadas (§5), y entonces
  hay que documentar el plan de datos en el PR: una migración down puede perder datos.
- Cada migración debe ser reversible o declarar explícitamente su plan de datos (decisión D9 de
  `cd-rollback`); el guard no sustituye esa revisión, la complementa.

## 9b. Verificación con volumen (change `cd-stage6-migration-volume-verification`)

La fase expand se mide sobre una DB poblada, **nunca** sobre staging en vacío:

1. **Seed sintético** (`scripts/ci/seed-volume-db.mjs`): SQL determinista
   (`setseed(0.42)`), `generate_series`, skew de FK (`power(random(), k)`),
   NULLs no uniformes, guard TRUNCATE. Datos sintéticos: no hay PII (decisión
   única en `stage-6-masked-data.md`).
2. **Medición** (`scripts/ci/migration-volume-verify.mjs`): `migrate deploy`
   cronometrado (falla si > `MIGRATION_DURATION_THRESHOLD_SEC`, default 300 s),
   lock waits vía `pg_stat_activity`/`pg_locks` **muestreados en paralelo
   durante la migración** (no después), `migrate diff --exit-code`
   (exit 2 = fallo; exige `SHADOW_DATABASE_URL`), `migrate status` y la suite
   de integración del workspace server. Los comandos de Prisma y npm corren con
   `cwd=apps/server`, donde viven `prisma/schema.prisma` y `prisma/migrations`.
3. **Reporte**: `migration-volume-report.json` (artifact 30 días) y exit 1 si
   cualquier check falla.

Workflow: `.github/workflows/migration-volume.yml` (semanal + dispatch, no por
PR). Prerrequisitos: `secrets.VOLUME_DATABASE_URL` (DB `volume-test`, el seed la
trunca) y `secrets.VOLUME_SHADOW_DATABASE_URL` (DB vacía y desechable: Prisma la
exige para `migrate diff --from-migrations`; sin ella el check falla con motivo
explícito), `vars.VOLUME_PARENTS` (opcional; si falta, el seed toma los IDs de
`users`/`products`/`warehouse` y aborta con mensaje claro si están vacías),
RDS param group con `log_lock_waits=on`
y `deadlock_timeout` (C5). Los dos secretos y la variable son de **repositorio**:
el workflow no declara `environment:`, así que los secretos de environment no se
resuelven. Tooling: Prisma nativo; Atlas lint queda descartado (consistencia con
el stack).

## 10. Referencias

- Change: `openspec/changes/cd-stage6-db-migrations-staging/{proposal,tasks}.md`.
- Stage 10 produccion (EXPAND): `docs/ci-cd/stage10-db-expand.md` y §11.
- Change Stage 10 produccion: `openspec/changes/cd-stage10-db-expand/`.
- Stage 4 (contrato schema ↔ migraciones): `docs/ci-cd/db-migrations-stage4.md`.
- Runbook de activación de Stage 6: `docs/ci-cd/stage-6-deploy-staging-adjusted.md`.
- Run-task previo (rollback de BD): `docs/ci-cd/aws-deploy-architecture.md` (Database Rollback).
- Tarea padre: `cd-aws-deploy-pipeline` 7.3.

## 11. Produccion (Stage 10 DEPLOY — change `cd-stage10-db-expand`)

La fase EXPAND de produccion reutiliza la misma politica expand-only de §3 a
mediante `scripts/ci/cd-stage10-db-expand.mjs` (importa `analyzeMigrations` de
`migration-expand-guard.mjs`; no se duplica la logica):

- **Solo aditiva**: DROP/RENAME/TRUNCATE (CONTRACT) → FAIL (fail-closed).
  CONTRACT queda diferido a `cd-stage10-contract-migrations` (release
  posterior: rollout al 100%, ventana de rollback vencida y snapshot
  verificado).
- **Orden**: `cd-stage10-db-expand` declara `needs: [cd-stage10-iac-apply]`,
  `if: success()`. `cd-stage10-canary-strategy` declara
  `needs: [cd-stage10-db-expand]`, asi que la migracion corre antes del
  deploy de app (canary). El script valida `STAGE10_IAC_STATUS` (`PASS | N/A`).
- **Aplicacion**: `npx --no-install prisma migrate deploy` en `apps/server`
  con `secrets.PROD_DATABASE_URL`. Si falla → FAIL (fail-closed, el deploy no
  continua). Si Prisma responde `No pending migrations to apply` → N/A
  (exit 0).
- **N/A**: sin archivos de migracion, sin pendientes o sin
  `PROD_DATABASE_URL` → N/A (exit 0).
- **Evidencia**: `stage10-reports/db-expand.json` (artifact
  `evidence-stage10-db-expand-<run_id>`, 90 dias).
- **Rollback**: no se revierte la migracion; EXPAND es compatible con la
  version vieja y la nueva (§9).
- **Limite**: el job ejecuta el wrapper en el runner. Si la RDS de produccion
  no acepta las IPs del runner, se debe ejecutar el mismo wrapper en un task
  one-off ECS, como en staging (§6). No hay RDS de produccion en este
  entorno; la aplicacion real no se ejecuto.

Detalle y pruebas: `docs/ci-cd/stage10-db-expand.md`,
`docs/traceability/cd-stage10-db-expand.md` y
`scripts/ci/cd-stage10-db-expand.test.mjs`.
