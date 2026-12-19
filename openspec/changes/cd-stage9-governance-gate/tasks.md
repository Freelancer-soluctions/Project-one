# Tasks - cd-stage9-governance-gate

## 1. Workflow

- [ ] 1.1 Añadir job `cd-stage9-governance-gate` en `.github/workflows/deploy.yml` (Stage 9 GOVERNANCE), needs `stage9-testing`, `stage9-performance`, `stage9-security` (A: fail-closed).
- [ ] 1.2 Implementar A (verificaciones automáticas): integridad/enlace compartidos, quality por registro, security por readiness.json, release notes/CHANGELOG, policy-as-code (Conftest), rollback gate, code freeze, waivers/SoD.
- [ ] 1.3 Implementar B (aprobación humana): clasificación de riesgo, environment approval (prevent self-review, digest+commit pinned, caducidad ≤7 d), SRB solo si riesgo alto, change request (Issue con plantilla).
- [ ] 1.4 Implementar C (sellado): release evidence bundle adjunto a la release en borrador (draftRelease=true), rechazo conservado y bloqueante.
- [ ] 1.5 Implementar ruta de emergencia (checklist reducido + post-revisión).
- [ ] 1.6 Enganchar al agregador `stage9-governance`.
- [ ] 1.7 Verificar con `actionlint`.

## 2. Scripts

- [ ] 2.1 Crear `scripts/ci/stage9-governance-gate.mjs` (A: verificaciones automáticas, fail-closed).
- [ ] 2.2 Implementar lectura del registro de Stage 4 (analysisId + alert_status + commit).
- [ ] 2.3 Implementar lectura de la sección de seguridad del readiness.json de Stage 7.
- [ ] 2.4 Implementar policy-as-code (Conftest) sobre plan/task-def/WAF.
- [ ] 2.5 Implementar rollback gate (digest prod, digest anterior, attestation, clasificación de migraciones).
- [ ] 2.6 Implementar code freeze check.

## 3. Verificación

- [ ] 3.1 Pruebas unitarias del script.
- [ ] 3.2 Smoke test: A pasa → B se solicita; A falla → B no se solicita.
- [ ] 3.3 `openspec validate cd-stage9-governance-gate --strict`.
- [ ] 3.4 Actualizar `docs/traceability/cd-stage9-governance-gate.md`.

## 4. Documentación

- [ ] 4.1 Actualizar caja GOVERNANCE de Stage 9 en §23.3 (reemplazar por la nueva).
- [ ] 4.2 Actualizar §71.3 (mapeo OpenSpec) con el nuevo change.
