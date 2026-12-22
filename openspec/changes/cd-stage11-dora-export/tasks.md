# Tasks - cd-stage11-dora-export

## 1. Implementación

- [x] 1.1 Crear job de export DORA (5 métricas) — `scripts/ci/dora-metrics-export.mjs` + workflow `.github/workflows/dora-metrics.yml` (job `dora-export`, reporte, notificación `if: failure()`).
- [x] 1.2 Quitar nota "(AI/ML/LLM only)" del doc (ya aplicado) — eliminada de la caja Stage 11 y §26.1 de `docs/ci-cd/ci-cd-pipeline-empresarial.md` (test lo verifica).
- [x] 1.3 Fuente: deploy history Stages 7-10 — `--history` (contrato `deploy-history.json`) o `--github` (deployments/statuses/commits de producción vía API).

## 2. Verificación

- [x] 2.1 Ejecutar export; verificar 5 métricas presentes — `scripts/ci/dora-metrics-export.test.mjs` (fixture + history vacío + CLI); no ejecutado en Actions.
- [x] 2.2 openspec validate cd-stage11-dora-export.
- [x] 2.3 Actualizar docs/traceability/cd-stage11-dora-export.md.
