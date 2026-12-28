# Stage 10 — DB Migration EXPAND (produccion)

Change `cd-stage10-db-expand`. **Bloqueante.** Implementa el item 4 de la caja
DEPLOY Stage 10 (§14.9 y diagrama §23.3).

## 1. Reglas

- **Solo migraciones aditivas** (ADD COLUMN, CREATE TABLE/INDEX, ADD CONSTRAINT
  nullable). Reutiliza `analyzeMigrations` de
  `scripts/ci/migration-expand-guard.mjs` (Stage 6); no se duplica la politica.
- **CONTRACT excluido**: DROP/RENAME/TRUNCATE (u otra operacion destructiva)
  → FAIL (fail-closed). Diferido a `cd-stage10-contract-migrations` (release
  posterior).
- **Orden**: corre despues de IaC apply y antes del deploy de app (canary).
  `needs: [cd-stage10-iac-apply]` y `cd-stage10-canary-strategy` declara
  `needs: [cd-stage10-db-expand]`. El script valida `iacStatus` (`PASS` o
  `N/A`); otro valor → FAIL.
- **Sin migraciones pendientes / sin archivos SQL → N/A (exit 0)**.
- **Aplicacion**: `npx --no-install prisma migrate deploy` en `apps/server`
  con `DATABASE_URL`. Si falla → FAIL (fail-closed). Si Prisma responde
  `No pending migrations to apply` → N/A (exit 0).
- **Sin `DATABASE_URL`** (o `--dry-run`) no se aplica: `--dry-run` → PASS;
  sin `DATABASE_URL` → N/A con warning (documentado, no bloquea).
- **Rollback**: no hace falta revertir migraciones; EXPAND es compatible con
  la version vieja y la nueva (D5).

## 2. Script wrapper

`scripts/ci/cd-stage10-db-expand.mjs`:

- Entradas: `--migrations <dir>` (default
  `apps/server/prisma/migrations`), `--files a.sql,b.sql` (opcional),
  `--iac-status PASS|N/A` (o `STAGE10_IAC_STATUS`, default `PASS`),
  `--database-url <url>` (o `DATABASE_URL`), `--prisma-cwd <dir>` (default
  `apps/server`), `--dry-run`, `--now`, `--out` (default
  `stage10-reports/db-expand.json`).
- Exporta `findMigrationFiles`, `readMigrationFiles`, `runMigrationApply`,
  `evaluateGate`.
- Salida: reporte `kind: cd-stage10-db-expand` con `verdict`
  (`PASS | FAIL | N/A`), `ordering`, `migrations` (`count`, `files`,
  `violations`, `waived`), `apply` (`status`, `command`, `output`, `error`),
  `warnings`, `errors`.
- Exit: 0 PASS / N/A, 1 FAIL (incl. errores de uso, fail-closed).

Checks (fail-closed):

1. Orden: `iacStatus` en `PASS | N/A`.
2. Sin archivos SQL → N/A.
3. `analyzeMigrations`: toda operacion destructiva fuera del mismo conjunto
   → FAIL (incluye mensaje de CONTRACT diferido).
4. `--dry-run` → PASS sin aplicar.
5. Sin `DATABASE_URL` → N/A + warning.
6. Aplicar: exito → PASS (o N/A si no hay pendientes); fallo → FAIL.

## 3. Job en `deploy.yml`

- `cd-stage10-db-expand` en Stage 10 DEPLOY,
  `needs: [cd-stage10-iac-apply]`, `if: success()`,
  `permissions: { contents: read }`, `timeout-minutes: 15`.
- Ejecuta el script con `apps/server/prisma/migrations`,
  `secrets.PROD_DATABASE_URL` y `vars.STAGE10_IAC_STATUS` (default `PASS`).
- Sube `evidence-stage10-db-expand-<run_id>` (retencion 90 d).
- `cd-stage10-iac-apply`: placeholder de orden (notice) hasta que aterrice el
  change `cd-stage10-iac-apply`, que lo reemplaza. Existe para satisfacer
  `needs: [cd-stage10-iac-apply]` y actionlint.
- Agregador: membership declarada aqui; el registro en `stage10-deploy-*`
  (`needs`) solo lo escribe `cd-stage10-deploy-aggregator-topology`.

## 4. Pruebas

`scripts/ci/cd-stage10-db-expand.test.mjs`: additiva → PASS; reutilizacion de
`migration-expand-guard.mjs`; DROP/RENAME/TRUNCATE y mezcla → FAIL; objeto
creado y borrado en el mismo conjunto (waiver); migraciones actuales del repo
siguen expand-only; orden violado → FAIL; IaC N/A valido; sin migraciones →
N/A; apply falla → FAIL; sin pendientes → N/A; apply OK → PASS; sin
`DATABASE_URL` → N/A + warning; `runMigrationApply` no lanza; dir inexistente
→ FAIL; CLI (N/A 0, dry-run PASS 0, destructiva FAIL 1) y wiring del job en
`deploy.yml`.

## 5. Limites

- No hay RDS de produccion ni `secrets.PROD_DATABASE_URL` en este entorno: la
  aplicacion real con `prisma migrate deploy` no se ejecuto. La logica se
  prueba con `--dry-run` y con un runner de apply simulado.
- El diseño de task one-off ECS de Stage 6 no se replica aqui; el job de este
  change invoca el wrapper en el runner. Si la RDS de produccion no acepta las
  IPs del runner, se debera ejecutar el mismo wrapper en un task one-off ECS
  (como staging §6 de `docs/ci-cd/stage-6-db-migrations.md`).
- El wiring completo al deploy a produccion (agregadores `stage10-deploy-*`)
  depende de `cd-stage10-deploy-aggregator-topology`.
