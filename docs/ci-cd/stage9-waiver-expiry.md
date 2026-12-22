# Stage 9 — Waiver Expiry

Change `cd-stage9-waiver-expiry`. **Bloqueante (fail-closed)**. Un waiver con
fecha `deadline` vencida bloquea el veredicto de release readiness (Stage 7)
y su re-verificación en Stage 9.

## 1. Regla

- Fuente del register: `waiver-register.json` producido por
  `ci-stage7-release-readiness-report` (waivers de
  `docs/quality/waivers.json`, tests en cuarentena y excepción SoD).
- `evaluateWaiverExpiry(entries, { today })` en
  `scripts/ci/release-readiness-report.mjs` compara `deadline` (YYYY-MM-DD)
  contra la fecha de referencia (default: hoy, `new Date()`).
- `deadline < hoy` → waiver vencido → FAIL (fail-closed).
- `deadline == hoy` o futura → válido.
- Deadline ausente o inválido, o fecha de referencia inválida → FAIL
  (fail-closed).

## 2. Integración

- `writeReadinessEvidence` evalúa la expiración sobre `register.entries`
  (también los tests en cuarentena y la excepción SoD). Si hay algún waiver
  vencido:
  - `readiness.json` pasa a `verdict: FAIL`, añade los errores a
    `reasons`, y guarda `waiversExpiry`;
  - `waiver-register.json` incluye `expiry`;
  - el CLI sale con código 1 (bloquea `governance-release-readiness-report`
    y, por cadena, `deploy-production`).
- `verifyReadinessFile(readinessPath, { today })` re-verifica el
  `waiver-register.json` hermano contra la fecha actual (fail-closed) cuando
  Stage 9 consume la evidencia.
- `stage9-acceptance-verification.mjs` ya re-verifica el registro de waivers
  en Stage 9; este change añade el chequeo en el productor Stage 7.
- Flags CLI: `--today YYYY-MM-DD` (determinista para tests y verificación).

## 3. Pruebas

`scripts/ci/release-readiness-report.test.mjs`:

- waiver vencido → `evaluateWaiverExpiry` FAIL y `expired` con días vencidos;
- waiver válido → PASS; deadline == hoy → PASS;
- deadline ausente/inválido o fecha inválida → FAIL;
- `writeReadinessEvidence` con waiver vencido → readiness FAIL y
  `verifyReadinessFile` falla;
- `writeReadinessEvidence` con waiver válido → PASS; verificado tras el
  deadline → FAIL.
