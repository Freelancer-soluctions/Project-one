# Tasks - cd-stage9-evidence-archive

## 1. Implementación

- [x] 1.1 Crear job que copia evidencia Stage 7 + manifiesto + resúmenes Stage 8 antes de 90 d — job `cd-stage9-evidence-archive` en `deploy.yml` + `scripts/ci/stage9-evidence-archive.mjs`; registrado en `stage9-governance.needs`.
- [x] 1.2 Verificar SHA-256 de cada archivo vs manifiesto — `archiveEvidence` (fail-closed; re-verifica tras copiar; `archive-manifest.json`).
- [x] 1.3 Subir como artifact con retention explícito — artifact `evidence-stage9-compliance-archive-<run_id>`, `retention-days: 90`, `if: always()`.

## 2. Verificación

- [x] 2.1 Ejecutar archive; verificar hashes — ejecutado vía CLI/tests con fixtures de manifiesto + evidencia (PASS/FAIL); no ejecutado en GitHub Actions en este entorno.
- [x] 2.2 openspec validate cd-stage9-evidence-archive.
- [x] 2.3 Actualizar docs/traceability/cd-stage9-evidence-archive.md.
