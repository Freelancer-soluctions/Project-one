# Design - cd-stage9-acceptance-verification

## Decisiones

### D1. Descarga por artifact ID (cross-run safe)

Usar `actions/download-artifact` con `github-token` (permiso `actions: read`) y `run-id` cuando Stage 7 y Stage 9 sean
workflows separados; en el repo actual son jobs del mismo workflow (`deploy.yml`), por lo que se usa el default
(same-run). Soporte adicional para `artifact-ids` para evitar colisiones de nombre. La CLI `gh run download RUN_ID -n
ARTIFACT_NAME` queda como fallback documentado.

### D2. Integridad: recalcular SHA-256

Para cada archivo del artifact, recalcular SHA-256 y comparar con el valor del manifiesto. Cualquier diferencia o
archivo ausente → FAIL (fail-closed). El manifiesto ya trae SHA-256 por archivo (Stage 7), así que no se añade trabajo
a Stage 7.

### D3. Disponibilidad: fail-closed

Si el artifact o el run ya expiraron por retención (90 d por defecto; 1–400 d privado / 1–90 d público) → FAIL.
La copia duradera la hace `cd-stage9-evidence-archive` (debe aterrizar antes o con este change).

### D4. Enlace exacto

`commit SHA + digest del manifiesto` del record == candidato que Stage 10 desplegará (mismo digest, sin rebuild).
Si difiere → FAIL.

### D5. Vigencia

Un commit nuevo o un digest distinto invalida el record (buena práctica de diseño, no requisito de plataforma ni de
estándares). Edad máxima = 30 días (`vars.STAGE9_RECORD_MAX_AGE_DAYS`, default 30), justificado por: precedente de
plataforma (jobs en espera expiran a 30 d), margen 3× dentro de la retención de 90 d, y cadencia de release semanal/
quincenal.

### D6. Completitud

Checklist firmado, aprobador nombrado, criterios de aceptación definidos ANTES (IDs de requisito del PRD), sin ítems
pendientes. Todos obligatorios; falta cualquiera → FAIL.

### D7. Waivers

Ninguno vencido en el registro de Stage 7. Vencido → FAIL (delegado a `cd-stage9-waiver-expiry`).

### D8. SoD

Si aprobador = autor, debe existir la excepción registrada (owner, deadline, reason). El gate verifica la existencia de
la excepción, no la decide.

### D9. Rechazo

Un record "rejected" se conserva y bloquea (no se sobrescribe ni se ignora).

### D10. Hotfix

El gate no se salta. Checklist reducido (integridad + enlace exacto + completitud + aprobación de emergencia nombrada +
registro de waivers) + post-revisión ≤5 días hábiles (checklist completo + revisión de la ruta reducida, al audit trail).
Post-revisión vencida → time-boxed waiver o bloqueo del siguiente release. Justificado por ISO 27002 8.32 f) (emergencia
y contingencia) y CC8.1 (aprobar y probar antes de implementar).

### D11. Salida

Veredicto PASS/FAIL + referencia al record → GOVERNANCE de Stage 9 (consolidación de audit trail + compliance evidence
archive). Enganche a `stage9-testing`.

## Archivos afectados

- Nuevo `scripts/ci/stage9-acceptance-verification.mjs` + test.
- `.github/workflows/deploy.yml` (job en Stage 9 TESTING).
- `docs/quality/test-evidence-convention.md` (§5.3, ya actualizado).
- `docs/ci-cd/ci-cd-pipeline-empresarial.md` §71.
