# Tasks - cd-stage9-governance-gate

## 1. Workflow

- [x] 1.1 Añadir job `cd-stage9-governance-gate` en `.github/workflows/deploy.yml` (Stage 9 GOVERNANCE), needs `stage9-testing`, `stage9-performance`, `stage9-security` (A: fail-closed).
- [x] 1.2 Implementar A (verificaciones automáticas): integridad/enlace compartidos, quality por registro, security por readiness.json, release notes/CHANGELOG, policy-as-code (Conftest), rollback gate, code freeze, waivers/SoD.
- [x] 1.3 Implementar B (aprobación humana): clasificación de riesgo, environment approval (prevent self-review, digest+commit pinned, caducidad ≤7 d), SRB solo si riesgo alto, change request (Issue con plantilla).
- [x] 1.4 Implementar C (sellado): release evidence bundle adjunto a la release en borrador (draftRelease=true), rechazo conservado y bloqueante.
- [x] 1.5 Implementar ruta de emergencia (checklist reducido + post-revisión).
- [x] 1.6 Enganchar al agregador `stage9-governance`.
- [x] 1.7 Verificar con `actionlint`.

## 2. Scripts

- [x] 2.1 Crear `scripts/ci/stage9-governance-gate.mjs` (A: verificaciones automáticas, fail-closed).
- [x] 2.2 Implementar lectura del registro de Stage 4 (analysisId + alert_status + commit).
- [x] 2.3 Implementar lectura de la sección de seguridad del readiness.json de Stage 7.
- [x] 2.4 Implementar policy-as-code (Conftest) sobre plan/task-def/WAF.
- [x] 2.5 Implementar rollback gate (digest prod, digest anterior, attestation, clasificación de migraciones).
- [x] 2.6 Implementar code freeze check.

## 3. Verificación

- [x] 3.1 Pruebas unitarias del script.
- [x] 3.2 Smoke test: A pasa → B se solicita; A falla → B no se solicita.
- [x] 3.3 `openspec validate cd-stage9-governance-gate --strict`.
- [x] 3.4 Actualizar `docs/traceability/cd-stage9-governance-gate.md`.

## 4. Documentación

- [x] 4.1 Actualizar caja GOVERNANCE de Stage 9 en §23.3 (reemplazar por la nueva).
- [x] 4.2 Actualizar §71.3 (mapeo OpenSpec) con el nuevo change.
