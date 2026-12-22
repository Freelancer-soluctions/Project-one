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

### D3. Disponibilidad: fail-closed (semántica de recuperación)

Si el artifact o el run ya expiraron por retención (90 d por defecto; 1–400 d privado / 1–90 d público) → FAIL.
**No hay fallback automático a la copia duradera**: el gate falla cerrado y el release queda bloqueado hasta que
el record se regenere en Stage 7 (un nuevo run produce un artifact nuevo). La copia duradera que hace
`cd-stage9-evidence-archive` sirve para **auditoría y evidencia** (compliance archive), no para desbloquear el
gate. La documentación §71.1/§71.6 refleja esto (sin palabra "recuperación").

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

### D7. Waivers (ownership)

El gate **lee** el registro de waivers de Stage 7 y falla si alguno está vencido (FAIL). La producción y el
mantenimiento del registro (campos owner/deadline/reason, expiración) son responsabilidad de
`cd-stage9-waiver-expiry`. El gate no produce ni modifica el registro; solo lo consume (read-only).

### D8. SoD

Si aprobador = autor, debe existir la excepción registrada (owner, deadline, reason). El gate verifica la existencia de
la excepción, no la decide.

### D9. Rechazo

Un record "rejected" se conserva y bloquea (no se sobrescribe ni se ignora).

### D10. Hotfix

El gate no se salta. Checklist reducido (integridad + enlace exacto + completitud + aprobación de emergencia nombrada +
registro de waivers) + post-revisión ≤5 días hábiles (checklist completo + revisión de la ruta reducida, al audit trail).
Post-revisión vencida → time-boxed waiver o bloqueo del siguiente release. Justificado por ISO 27002 8.32 f) (emergencia
y contingencia) y CC8.1 (aprobar y probar antes de implementar). El valor de **5 días hábiles es diseño propio**
(criterio del equipo, sin fuente normativa; típico de ventana de post-incident review), sobreescribible.

### D11. Salida

Veredicto PASS/FAIL + referencia al record → GOVERNANCE de Stage 9 (consolidación de audit trail + compliance evidence
archive). Enganche a `stage9-testing`.

## Review findings (2026-12-17, @reviewer, design/arch)

Veredicto inicial: NEEDS CHANGES. Items requeridos aplicados en este archivo y en spec.md/tasks.md: M3 (semántica de
recuperación fail-closed), M4 (task 3.1 con `needs: governance-acceptance-record`), M5 (ownership de waivers), M6
(hotfix post-review determinista + 5 d flaggeado como diseño propio).

Items pendientes (suggestions, no bloqueantes):

- m4 (MINOR): §5.3 omitió Completitud/Waivers/Rechazo — **aplicado** en docs/quality/test-evidence-convention.md.
- m7 (MINOR): D10 ahora flaggea los 5 días hábiles como diseño propio — **aplicado**.
- m10 (MINOR): añadir escenario fail-closed cuando el productor (governance-acceptance-record) está ausente / artifact
  nunca subido; y mecanismo de verificación de "criterios definidos ANTES" (timestamp del productor).
- m8 (MINOR): nombre del job `cd-stage9-acceptance-verification` rompe la convención de Stage 7 (box-topic sin prefijo
  de change); evaluar renombrar a `governance-acceptance-verification`.

## Archivos afectados

- Nuevo `scripts/ci/stage9-acceptance-verification.mjs` + test.
- `.github/workflows/deploy.yml` (job en Stage 9 TESTING).
- `docs/quality/test-evidence-convention.md` (§5.3, ya actualizado).
- `docs/ci-cd/ci-cd-pipeline-empresarial.md` §71.
