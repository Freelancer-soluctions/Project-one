# Tasks - cd-stage9-acceptance-verification

## 1. Script

- [ ] 1.1 Crear `scripts/ci/stage9-acceptance-verification.mjs` (CLI: `--record`, `--manifest`, `--candidate-commit`, `--candidate-digest`, `--max-age-days`).
- [ ] 1.2 Implementar descarga por artifact ID (run-id + token actions:read) con fallback CLI.
- [ ] 1.3 Implementar recálculo SHA-256 vs manifiesto (integridad).
- [ ] 1.4 Implementar fail-closed por artifact/run expirado (disponibilidad).
- [ ] 1.5 Implementar enlace exacto (commit SHA + digest vs candidato).
- [ ] 1.6 Implementar vigencia (commit/digest nuevo invalida; edad máxima).
- [ ] 1.7 Implementar completitud (checklist firmado, aprobador, criterios PRD, sin pendientes).
- [ ] 1.8 Implementar verificación de waivers no vencidos (delegar a registro Stage 7).
- [ ] 1.9 Implementar verificación de excepción SoD cuando aprobador = autor.
- [ ] 1.10 Implementar bloqueo ante record "rejected".
- [ ] 1.11 Implementar ruta hotfix (checklist reducido + post-revisión).
- [ ] 1.12 Emitir veredicto PASS/FAIL + referencia al record.

## 2. Tests

- [ ] 2.1 Unit tests: hash OK → pass; hash distinto → fail; archivo ausente → fail.
- [ ] 2.2 Unit tests: artifact expirado → fail (fail-closed).
- [ ] 2.3 Unit tests: commit/digest distinto → fail.
- [ ] 2.4 Unit tests: record vencido por edad → fail.
- [ ] 2.5 Unit tests: checklist incompleto → fail; aprobador ausente → fail.
- [ ] 2.6 Unit tests: waiver vencido → fail.
- [ ] 2.7 Unit tests: aprobador = autor sin excepción → fail; con excepción → pass.
- [ ] 2.8 Unit tests: record rejected → fail (conservado).
- [ ] 2.9 Unit tests: hotfix checklist reducido → pass; post-revisión vencida → fail.

## 3. Workflow

- [ ] 3.1 Añadir job `cd-stage9-acceptance-verification` en `.github/workflows/deploy.yml` (Stage 9 TESTING), needs `governance-acceptance-record` (productor del artifact) + `cd-stage9-evidence-archive` (copia duradera, orden de change, no fallback del gate), if: always().
- [ ] 3.2 Enganchar al agregador `stage9-testing`.
- [ ] 3.3 Verificar con `actionlint`.

## 4. Verificación

- [ ] 4.1 Smoke test del script con record válido → PASS.
- [ ] 4.2 Smoke test con record manipulado → FAIL.
- [ ] 4.3 `openspec validate cd-stage9-acceptance-verification --strict`.
- [ ] 4.4 Actualizar `docs/traceability/cd-stage9-acceptance-verification.md`.

## 5. Documentación

- [ ] 5.1 Confirmar §5.3 de `docs/quality/test-evidence-convention.md` (ya actualizado).
- [ ] 5.2 Actualizar §71.3 (mapeo OpenSpec) con estado "implementado".
