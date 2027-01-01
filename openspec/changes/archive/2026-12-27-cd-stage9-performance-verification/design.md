# Design - cd-stage9-performance-verification

## Decisiones

### D1. Descarga por artifact ID (cross-run safe)

Usar `actions/download-artifact` con `github-token` (permiso `actions: read`) y `run-id` cuando Stage 8 y Stage 9
sean workflows separados; en el repo actual son jobs del mismo workflow (`deploy.yml`), por lo que se usa el default
(same-run). Soporte para `artifact-ids`. Fallback CLI `gh run download`.

### D2. Integridad: SHA-256 vs run record

Para cada archivo del perf-run-record, recalcular SHA-256 y comparar con el valor del run record. Cualquier diferencia
o archivo ausente → FAIL (fail-closed). El run record ya trae SHA-256 por archivo (Stage 8), así que no se añade trabajo
a Stage 8.

### D3. Disponibilidad: fail-closed

Si el artifact o el run ya expiraron por retención → FAIL. La copia duradera la hace `cd-stage9-evidence-archive`
(debe aterrizar antes o con este change). Sin fallback automático: el gate falla cerrado y el release queda bloqueado
hasta que se regenere el record en Stage 8.

### D4. Enlace exacto

`digest + commit` del run record == candidato que Stage 10 desplegará (mismo digest, sin rebuild). Si difiere → FAIL.

### D5. Soak reciente

Tomar la última corrida de soak exitosa desde su run record (requiere token con `actions:read`). Si el soak no es
reciente (misma línea de versión) → FAIL.

### D6. Baseline no aflojado

Comparar `baseline.json` del run record contra el que está en `main`. Si se aflojó → FAIL.

### D7. Veredicto

Si `perf-verdict.json` reporta FAIL en load/spike/429 inesperados → FAIL. WARN-ONLY se respeta según el modo configurado.

### D8. Salida

Veredicto PASS/FAIL + referencia al record → GOVERNANCE de Stage 9 (audit trail consolidation + compliance evidence
archive). Enganche a `stage9-performance`.

## Archivos afectados

- Nuevo `scripts/ci/stage9-performance-verification.mjs` + test.
- `.github/workflows/deploy.yml` (job en Stage 9 PERFORMANCE).
- `docs/ci-cd/ci-cd-pipeline-empresarial.md` §23.3 (caja PERFORMANCE de Stage 9).
