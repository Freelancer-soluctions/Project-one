# Tasks - cd-stage9-acceptance-verification

## 1. Script

- [x] 1.1 Crear `scripts/ci/stage9-acceptance-verification.mjs` (CLI: `--record`, `--manifest`, `--candidate-commit`, `--candidate-digest`, `--max-age-days`).
- [x] 1.2 Implementar descarga por artifact ID (run-id + token actions:read) con fallback CLI.
- [x] 1.3 Implementar recálculo SHA-256 vs manifiesto (integridad).
- [x] 1.4 Implementar fail-closed por artifact/run expirado (disponibilidad).
- [x] 1.5 Implementar enlace exacto (commit SHA + digest vs candidato).
- [x] 1.6 Implementar vigencia (commit/digest nuevo invalida; edad máxima).
- [x] 1.7 Implementar completitud (checklist firmado, aprobador, criterios PRD, sin pendientes).
- [x] 1.8 Implementar verificación de waivers no vencidos (delegar a registro Stage 7).
- [x] 1.9 Implementar verificación de excepción SoD cuando aprobador = autor.
- [x] 1.10 Implementar bloqueo ante record "rejected".
- [x] 1.11 Implementar ruta hotfix (checklist reducido + post-revisión).
- [x] 1.12 Emitir veredicto PASS/FAIL + referencia al record.

## 2. Tests

- [x] 2.1 Unit tests: hash OK → pass; hash distinto → fail; archivo ausente → fail.
- [x] 2.2 Unit tests: artifact expirado → fail (fail-closed).
- [x] 2.3 Unit tests: commit/digest distinto → fail.
- [x] 2.4 Unit tests: record vencido por edad → fail.
- [x] 2.5 Unit tests: checklist incompleto → fail; aprobador ausente → fail.
- [x] 2.6 Unit tests: waiver vencido → fail.
- [x] 2.7 Unit tests: aprobador = autor sin excepción → fail; con excepción → pass.
- [x] 2.8 Unit tests: record rejected → fail (conservado).
- [x] 2.9 Unit tests: hotfix checklist reducido → pass; post-revisión vencida → fail.

## 3. Workflow

- [x] 3.1 Añadir job `cd-stage9-acceptance-verification` en `.github/workflows/deploy.yml` (Stage 9 TESTING), needs `governance-acceptance-record` (productor del artifact) + `cd-stage9-evidence-archive` (copia duradera, orden de change, no fallback del gate), if: always(). — `cd-stage9-evidence-archive` aún no existe en deploy.yml (change pendiente); needs actual: `[deploy-staging, governance-acceptance-record]` + comentario para añadirlo cuando aterrice.
- [x] 3.2 Enganchar al agregador `stage9-testing`. — `stage9-testing` no existía aún en deploy.yml (dependencia `cd-stage9-aggregator-topology` pendiente); se añadió el job agregador con `needs: [cd-stage9-acceptance-verification]`.
- [x] 3.3 Verificar con `actionlint`.

## 4. Verificación

- [x] 4.1 Smoke test del script con record válido → PASS.
- [x] 4.2 Smoke test con record manipulado → FAIL.
- [x] 4.3 `openspec validate cd-stage9-acceptance-verification --strict`.
- [x] 4.4 Actualizar `docs/traceability/cd-stage9-acceptance-verification.md`.

## 5. Documentación

- [x] 5.1 Confirmar §5.3 de `docs/quality/test-evidence-convention.md` (ya actualizado).
- [ ] 5.2 Actualizar §71.3 (mapeo OpenSpec) con estado "implementado" — no aplica: §71 fue retirado de `docs/ci-cd/ci-cd-pipeline-empresarial.md` por reorganización concurrente; contrato en `docs/ci-cd/stage9-acceptance-verification.md`.
