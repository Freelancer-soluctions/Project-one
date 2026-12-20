# Stage 11 — Evidence Retention

Change `cd-stage11-evidence-retention`. **BLOCKING** (compliance: la evidencia
debe retenerse). Reporte/cumplimiento sin gate de merge; job propio en
`.github/workflows/evidence-retention.yml`; excluido de
`stage11-monitoring` / `stage11-complete`. El veredicto BLOCKING se aplica por
la checklist de release-readiness + gate manual.

## 1. Clases de retención (task 1.1)

Política versionada en `config/evidence-retention.json`:

| Clase | Qué guarda                                                                                         | Retención                                                                                                                                       | Store / operación                                              |
| ----- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| **A** | Artifacts de CI: reportes de tests, cobertura, lint, logs efímeros y adjuntos de CI                | **7–30 días** (default 30; `retention-days` por job)                                                                                            | GitHub artifacts → **expire** (borrado/expiración de artifact) |
| **B** | Evidencia de release y despliegue (release readiness, smoke, acceptance, archivos Stage 9/10)      | **90 días** en GitHub artifacts; se archiva con **7 días de lead** (día 83) → archivo en **S3 clase B durante 365 días** y lifecycle **expire** | `github-artifact` → `s3-archive`                               |
| **C** | Evidencia de compliance/auditoría (audit trail, access review, brechas, backups, DORA, postmortem) | **2555 días (7 años)**, mínimo de política                                                                                                      | **S3 Object Lock** (inmutable durante la retención)            |

- Coste: storage + requests + versiones retenidas (versionado automático
  habilitado en ambos buckets S3). S3 Object Lock no tiene cargo separado.
- Rotación/archivo/expiración se planifica por clase y se ejecuta en el
  workflow diario (§4). No hay servicios de archivo pagos (non-goal).

## 2. Decisión de Object Lock y duraciones (task 1.2)

- **Modo por defecto: `GOVERNANCE`**, alineado con el default de
  `audit-trail-export` (`vars.AUDIT_TRAIL_OBJECT_LOCK_MODE` = `GOVERNANCE`).
  `COMPLIANCE` está permitido y se activa con
  `var.evidence_object_lock_mode = "COMPLIANCE"` (o
  `evidence_object_lock_mode` en staging) si el auditor/cliente lo exige.
- **Retención: 2555 días (7 años)** para clase C; el script exige
  `retainUntil >= createdAt + 2555 días` y rechaza modos más débiles que la
  política (si la política es `COMPLIANCE`, un objeto `GOVERNANCE` falla).
- **Pregunta abierta**: confirmar modo (GOVERNANCE vs COMPLIANCE) y duración
  exacta con auditor/cliente. La decisión y su base quedan registradas en
  `config/evidence-retention.json` (`objectLock.decision`).
- Clase B: archivo 365 días (1 año) en S3; GitHub retención 90 días con lead de
  7 días para archivar antes de que GitHub borre el artifact.

## 3. Bucket S3 Object Lock (task 1.3)

Terraform: `infrastructure/modules/evidence-retention/` (`main.tf`,
`variables.tf`, `outputs.tf`) + wiring en
`infrastructure/envs/staging/main.tf` (`module "evidence_retention"`) y
variables en `infrastructure/envs/staging/variables.tf`:

- Bucket **clase C** (`project-one-staging-evidence-class-c` por defecto):
  `object_lock_enabled = true`, `force_destroy = false`, versionado `Enabled`,
  `aws_s3_bucket_object_lock_configuration` con `default_retention` (modo
  `var.object_lock_mode`, días `var.class_c_retention_days` = 2555), public
  access block total, ownership `BucketOwnerEnforced`, SSE `AES256` con bucket
  key.
- Bucket **clase B** (`project-one-staging-evidence-class-b` por defecto):
  versionado, public access block, `BucketOwnerEnforced`, SSE `AES256`,
  lifecycle `expire-class-b-archive` con `expiration.days =
var.class_b_archive_retention_days` (365), expiración de versiones no
  vigentes a 30 días y abort de multipart incompleto a 7 días.
- Variables validadas: modo `GOVERNANCE|COMPLIANCE`, clase C ≥ 365 días,
  archivo clase B ≥ 90 días.
- **No aplicado en este entorno**: el bucket debe crearse con
  `terraform apply` en la cuenta real (staging/producción) y luego configurar
  `vars.EVIDENCE_CLASS_B_BUCKET` / `vars.EVIDENCE_CLASS_C_BUCKET`; los nombres
  de bucket deben ser únicos globalmente.

## 4. Script y jobs de rotación/archivo/expiración (task 1.4)

`scripts/ci/evidence-retention.mjs`:

- `policy [--policy ...] [--out]`: valida clases A/B/C, periodos, Object Lock,
  patrones de artifacts y `publishAfterProdSmoke`. Exit 0 `PASS`, 1 `FAIL`, 2
  uso/lectura.
- `collect --github-artifacts <json> --class-c-objects <json> [--policy ...]
[--out inventory.json]`: clasifica artifacts GitHub: `evidence-*` y
  `acceptance-record-*` → clase B; el resto → clase A; los artifacts de
  transporte de clase C (`evidence-audit-trail-*`, `evidence-access-review-*`,
  `evidence-breach-*`, `evidence-backup-restore-drill-*`,
  `evidence-compute-validity-*`) se excluyen del archivo B porque su copia
  durable ya está en Object Lock. Los objetos S3 clase C se mapean con
  `objectLockMode` y `objectLockRetainUntilDate`.
- `plan --inventory <json> [--policy ...] [--now ISO] [--out
stage11-reports/evidence-retention-plan.json]`:
  - Clase A: `expire` al alcanzar la retención (7–30 d) o si el artifact ya
    expiró; `keep` antes; retención fuera de rango → violación
    `class-a-retention-out-of-range`; store incorrecto →
    `class-a-store-invalid`.
  - Clase B: GitHub artifact `archive` al día 83 (90 − 7); `keep` antes;
    artifact expirado sin archivar → violación `class-b-archive-missed`;
    archivo S3 `expire` a los 365 días desde `archivedAt`; store inválido →
    `class-b-store-invalid`.
  - Clase C: exige `store: s3-object-lock`, `objectLockMode` válido y
    `retainUntil >= createdAt + 2555 d`; violaciones
    `class-c-store-invalid`, `class-c-lock-mode-missing-or-invalid`,
    `class-c-mode-weaker-than-policy`, `class-c-retention-missing`,
    `class-c-retention-too-short`; `retain` mientras el lock está activo;
    `expire` (elegible tras el lock, con aprobación manual) cuando venció.
  - Salida: `kind: stage11-evidence-retention`, `generatedAt`, `verdict`
    (`PASS|FAIL`), `actions` (`keep|expire|archive|retain` con `class`,
    `dueAt`, `reason`, `sourceId`), `violations`, `errors`, `counts`,
    `actionCounts`, `policy`. Exit 0 `PASS`, 1 `FAIL`, 2 uso.
- Inventario de ejemplo: `config/evidence-retention.sample-inventory.json`
  (no son artifacts reales).

Workflow `.github/workflows/evidence-retention.yml` (diario `0 4 * * *` +
`workflow_dispatch` con input booleano `confirm_class_c_expire` default
`false`):

- Gate `vars.EVIDENCE_RETENTION_ENABLED == 'true'`; requiere
  `vars.AWS_ROLE_ARN`, `vars.EVIDENCE_CLASS_B_BUCKET`,
  `vars.EVIDENCE_CLASS_C_BUCKET` (fail-closed). Permisos `contents: read`,
  `actions: write`, `id-token: write`; OIDC.
- Recolecta artifacts GitHub (`gh api --paginate`) y objetos clase C
  (`aws s3api list-objects-v2` + `head-object` para `ObjectLockMode` /
  `ObjectLockRetainUntilDate`), ejecuta `collect` y `plan`.
- Ejecuta acciones: clase A `expire` → `DELETE` del artifact; clase B
  `archive` → descarga zip, `aws s3 cp --sse AES256` a
  `s3://$EVIDENCE_CLASS_B_BUCKET/class-b/AAAA/MM/DD/<name>-<id>.zip` y borra el
  artifact GitHub; el expire del archivo B lo hace el lifecycle del bucket.
- Clase C: `expire` solo se ejecuta con `confirm_class_c_expire=true` en
  `workflow_dispatch` (aprobación manual); sin eso se omite y se registra.
- Evidencia: artifact `evidence-evidence-retention-<run_id>` (`if: always()`,
  90 días).
- Excluido del agregador y sin job en `deploy.yml`; BLOCKING vía checklist de
  release-readiness + gate manual.

## 5. GitHub immutable releases (ADR-003)

- **Publish-after-smoke pertenece a Stage 10**
  (`cd-stage10-immutable-release`): el release se publica después del smoke de
  producción; no se modifica aquí.
- GitHub immutable releases protegen tag/assets, pero siguen siendo borrables
  por un admin (el tag queda quemado si se borra). Por eso la evidencia de
  cumplimiento va a S3 Object Lock (clase C).

## 6. Pruebas

`scripts/ci/evidence-retention.test.mjs`: política A/B/C y rechazos; decisión
Object Lock GOVERNANCE/2555 y open point; plan del inventario de ejemplo
(keep/expire A, archive/expire B, retain C con conteos); clase A dentro/fuera
de rango, store y expirado; clase B keep/archive/missed/S3 keep-expire/store;
clase C lock/store/modo/duración mínima/lock vencido/modo más débil; entradas
malformadas, política y now inválidos; `buildInventory` (A/B, exclusión de
transporte C, objeto S3 C con epoch, entradas inválidas); CLI `plan`/`collect`/
`policy` (PASS/FAIL/exit 2); Terraform (Object Lock, versioning, lock config,
public access block, BucketOwnerEnforced, SSE AES256, force_destroy false,
lifecycle clase B, variables y wiring staging); wiring del workflow; doc, marca
`(exists)` en `§23.3` y ausencia en `deploy.yml`; tasks marcadas.

## 7. Staging (task 2.3)

- Validación local con el inventario de ejemplo (`plan` PASS, 5 acciones) y la
  política; **no** se aplicó Terraform ni se ejecutó el workflow contra AWS en
  este entorno (pendiente: `terraform apply`, configurar variables y correr el
  workflow en staging).
