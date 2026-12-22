# Stage 11 — Audit Trail Export (Immutable Storage)

Change `cd-stage11-audit-trail-export`. **BLOCKING** (evidencia de compliance),
reporte post-CD. No tiene gate de merge ni job en `deploy.yml`; corre en su
propio workflow programado y queda fuera de `stage11-monitoring` /
`stage11-complete`.

## 1. Reglas

- **Almacén inmutable** (task 1.1): el export consume el bucket S3 Object Lock
  de `cd-stage11-evidence-retention` (`vars.AUDIT_TRAIL_BUCKET`). Este change
  **no** crea el bucket. El modo (`GOVERNANCE`/`COMPLIANCE`) y la retención
  (default 2555 días) vienen de variables.
- **Fuentes** (task 1.2): polling REST de GitHub (sin streaming en
  Free/Team):
  - Actions runs y logs (API de GitHub, disponible en Free/Team).
  - Audit log de GitHub: solo Enterprise (`--enterprise`). En Free/Team no hay
    API/Git events ni streaming y los Git events de org duran 7 días; se
    documenta como gap aceptado en `audit-log-gap.json`.
  - Git history, approvals/waivers (Stage 9), deployment events (Stage 10),
    incidents (Stage 11) y copia de CloudTrail: desde el input de evidencia
    (`--evidence`). Si falta una sección, se registra un gap en el manifiesto.
- **Manifiesto SHA-256** (task 1.3): `manifest.json` lista cada archivo con
  `path`, `sha256` y `bytes`, más `generatedAt`, `gaps` y `storage`
  (bucket, prefix, `objectLockMode`, `retainUntil`, `immutable: true`).
- **Prueba de recuperación periódica** (task 1.4): job diario que descarga el
  export, verifica hashes y tamaños, detecta archivos faltantes o inesperados,
  valida Object Lock/retención y restaura los archivos a otro directorio y
  re-verifica sus hashes.

## 2. Scripts

### `scripts/ci/audit-trail-export.mjs`

- `--evidence <archivo>` JSON con secciones `gitHistory`,
  `approvalsWaivers`, `deploymentEvents`, `incidents`, `cloudTrail`.
- `--github --repo owner/repo --token <token> --org <org> [--enterprise]
[--days N]`: polling de Actions runs/logs y, en Enterprise, audit log.
- `--out-dir` (default `audit-trail/export`), `--out` (default
  `audit-trail/audit-trail-report.json`), `--now` (ISO).
- Almacén: `--bucket`, `--prefix`, `--object-lock-mode`
  (`GOVERNANCE|COMPLIANCE`), `--retain-until` (ISO futuro), `--upload`.
  Con `--upload` sube cada archivo y el manifiesto con
  `aws s3api put-object --object-lock-mode ... --object-lock-retain-until-date`.
- Salida del reporte: `kind: stage11-audit-trail-export`, `generatedAt`,
  `outDir`, `fileCount`, `manifestSha256`, `sources`, `gaps`, `storage`,
  `uploaded`, `uploadPlan`.
- Exit: 0 OK; 1 fallo de exportación o subida; 2 uso/lectura/escritura.

Exporta además: `sha256`, `buildManifest`, `buildUploadPlan`,
`validateStorageConfig`, `collectGithubAudit`, `loadEvidence`,
`exportAuditTrail`, `verifyManifestIntegrity`, constantes `REPORT_KIND`,
`MANIFEST_KIND`, `MANIFEST_NAME`, `OBJECT_LOCK_MODES`,
`EVIDENCE_SECTIONS`, `AUDIT_LOG_GAP`.

### `scripts/ci/audit-trail-recovery.mjs`

- `--dir <export>`, `--restore-dir <dir>` (opcional), `--now` (ISO), `--out`
  (default `audit-trail-recovery/recovery-report.json`).
- Verifica manifiesto, hashes, tamaños, completitud y almacenamiento inmutable
  (modo Object Lock, `immutable`, retención no vencida). Con `--restore-dir`
  copia y re-verifica los archivos restaurados.
- Salida: `kind: stage11-audit-trail-recovery`, `verdict` (`PASS|FAIL`),
  `checks`, `filesVerified`, `restore`, `errors`.
- Exit: 0 PASS; 1 FAIL; 2 uso/escritura.

## 3. Workflow

`.github/workflows/audit-trail-export.yml` (`schedule` diario `0 3 * * *` +
`workflow_dispatch` con `enterprise`):

- Job `audit-trail-export`: gate `vars.AUDIT_TRAIL_ENABLED == 'true'`,
  permisos `contents: read`, `actions: read`, `id-token: write`; falla en
  cerrado si faltan `vars.AUDIT_TRAIL_BUCKET` o `vars.AWS_ROLE_ARN`; configura
  AWS con OIDC y ejecuta el export con `--upload`; artifact
  `evidence-audit-trail-<run_id>` (`if: always()`, 90 días).
- Job `audit-trail-recovery`: `needs: audit-trail-export`, descarga el
  artifact, ejecuta la verificación y restauración; artifact
  `evidence-audit-trail-recovery-<run_id>` (`if: always()`, 90 días).
- El workflow **no** crea el bucket (dependencia `cd-stage11-evidence-retention`).

## 4. Activación y staging (task 2.3)

1. Crear el bucket Object Lock en `cd-stage11-evidence-retention`
   (**pendiente en este entorno**; este change no lo crea).
2. Configurar `AUDIT_TRAIL_ENABLED=true`, `AUDIT_TRAIL_BUCKET`,
   `AWS_ROLE_ARN`, opcionalmente `AUDIT_TRAIL_OBJECT_LOCK_MODE` y
   `AUDIT_TRAIL_RETENTION_DAYS`. **Pendiente en este entorno.**
3. La validación local cubre export + manifiesto + recuperación/restauración
   con un fixture de evidencia; no se ejecutó el workflow en GitHub Actions ni
   contra S3 real.

## 5. Pruebas

`scripts/ci/audit-trail-export.test.mjs`: manifiesto SHA-256 y bytes; cambio
de hash; carga de evidencia y gaps; polling GitHub con fetch mock (runs,
logs, gap de audit log en Free/Team, audit log Enterprise, fallos); plan de
subida Object Lock y validación de configuración; export completo (fixture y
GitHub mock); subida con `aws s3api put-object` (mock); errores exit 1/2;
recuperación PASS con restauración; archivo manipulado/faltante/inesperado;
manifiesto ausente o inválido; almacenamiento no inmutable o retención
vencida; CLI export + recovery; wiring del workflow y marca `(exists)` en
`§23.3`.
