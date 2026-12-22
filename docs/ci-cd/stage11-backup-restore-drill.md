# Stage 11 — Backup & Restore Drill

Change `cd-stage11-backup-restore-drill`. **ADVISORY (gap)**: drill de reporte y
evidencia, no es gate de merge ni bloquea Stage 11. Corre en su propio
workflow, fuera del agregador (excluido por `ci-stage11-aggregator-topology`:
reporting).

## 1. RPO/RTO (task 1.1)

Datos críticos (fuente: `config/backup-restore-policy.json`):

| Dato                 | Store | Backup                                           | RPO    | RTO     |
| -------------------- | ----- | ------------------------------------------------ | ------ | ------- |
| `postgresql-primary` | RDS   | Snapshots automatizados + point-in-time recovery | 15 min | 120 min |

- **RPO**: la edad máxima del snapshot usado al iniciar el drill es 15 min.
- **RTO**: desde el inicio del drill hasta verificar la instancia restaurada
  es 120 min como máximo.
- Owner: `platform-team`. Objetivos declarados en la política; la evidencia
  los mide en cada drill.

## 2. Cadencia y coste (task 1.2)

- **Cadencia mensual** (ADR-003): día 1 de cada mes, 04:00 UTC
  (`cron: '0 4 1 * *'`).
- **Instancia efímera y teardown obligatorio** (ADR-002): cada drill crea una
  instancia RDS efímera (`project-one-restore-drill-<run_id>`) y la destruye al
  terminar (`--skip-final-snapshot --delete-automated-backups`). El script
  falla si el teardown falta o es anterior a la verificación, y si la duración
  total del drill supera `drillMaxDurationMinutes` (240).
- **Coste**: cómputo y storage de la instancia durante el drill + storage de
  snapshots. No hay servicio gestionado gratuito de prueba de backups
  verificado: **gap anotado** (no bloqueante).

## 3. Drill y medición de RTO (task 1.3)

`scripts/ci/backup-restore-drill.mjs`:

- `policy [--policy ...] [--out]`: valida la declaración (owner, cadencia
  mensual, RPO/RTO positivos por dato crítico, nota de coste). Exit 0 `PASS`,
  1 `FAIL`, 2 uso/lectura/escritura.
- `measure --drill <json> [--policy ...] [--now ISO] [--out]`:
  - entrada: `drillId`, `environment` (`staging`), `ephemeralIdentifier`,
    `snapshotIdentifier`, `snapshotAt`, `startedAt`, `restoreStartedAt`,
    `restoreCompletedAt`, `verifiedAt`, `tornDownAt` (ISO-8601).
  - mide RTO = `verifiedAt - startedAt` y RPO = `startedAt - snapshotAt` (en
    minutos); valida orden de fechas, fechas no futuras, RTO ≤ 120, RPO ≤ 15,
    teardown ≥ verificación y ≤ ahora, y duración total ≤ 240 min.
  - salida: `kind: stage11-backup-restore-drill`, `verdict` (`PASS|FAIL`),
    `gap: ADVISORY`, `checks` (`dates`, `fields`, `rto`, `rpo`, `teardown`,
    `costBudget`), `errors`, `measured` (`rtoMinutes`, `rpoMinutes`),
    `policy` (owner, cadencia, rpo/rto, target).
  - Exit 0 `PASS`, 1 `FAIL`, 2 uso/lectura/escritura.

## 4. Workflow (task 1.4)

`.github/workflows/backup-restore-drill.yml` (`schedule` mensual +
`workflow_dispatch`):

- Job `backup-restore-drill`, gate `vars.BACKUP_RESTORE_DRILL_ENABLED == 'true'`,
  `permissions: contents: read, id-token: write`.
- Falla en cerrado si faltan `vars.AWS_ROLE_ARN` o
  `vars.BACKUP_RESTORE_DRILL_DB_INSTANCE`; configura AWS con OIDC.
- Flujo: último snapshot automatizado de RDS → `restore-db-instance-from-db-snapshot`
  a instancia efímera → espera `available` → verifica estado → `delete-db-instance`
  → espera `deleted`. Un `trap cleanup EXIT` borra la instancia si algo falla a
  mitad. Escribe `stage11-reports/backup-restore-drill.json` y ejecuta
  `measure`, que produce `stage11-reports/backup-restore-evidence.json`.
- Artifact `evidence-backup-restore-drill-<run_id>` (`if: always()`, 90 días).

## 5. Activación y staging (task 2.3)

1. Configurar `BACKUP_RESTORE_DRILL_ENABLED=true`,
   `BACKUP_RESTORE_DRILL_DB_INSTANCE` (identificador de la RDS de staging),
   `AWS_ROLE_ARN` y opcionalmente `BACKUP_RESTORE_DRILL_INSTANCE_CLASS`.
   **Pendiente en este entorno.**
2. Validación local: `measure` y `policy` con un drill fixture de staging. **No**
   se ejecutó el restore contra AWS ni se midió un RTO real.

## 6. Pruebas

`scripts/ci/backup-restore-drill.test.mjs`: política RPO/RTO y rechazos;
cadencia mensual y nota de coste/teardown; drill PASS con RTO 35 min y RPO
360 min; RTO excedido; RPO excedido; teardown ausente/fuera de orden/lento;
campos, entorno y fechas inválidas; CLI `measure` y `policy` (PASS/FAIL/errores);
wiring del workflow (cron mensual, gate, OIDC, snapshot/restore/teardown/trap,
measure, artifact); doc y marca `(exists)` en `§23.3`.
