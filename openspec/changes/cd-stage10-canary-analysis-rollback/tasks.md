# Tasks - cd-stage10-canary-analysis-rollback

- [x] 1.1 Crear AnalysisTemplate/AnalysisRun de Argo Rollouts con Prometheus (successCondition len(result)>0).
- [x] 1.2 Definir steps canary 5/25/50/100 con analysis por paso.
- [x] 1.3 Añadir job cd-stage10-canary-analysis-rollback en deploy.yml con needs:[cd-stage10-traffic-router], if: success().
- [x] 1.4 Configurar auto-rollback (peso canary a 0) en fallo.
- [ ] 1.5 Definir valor del minimo de requests (spike) y actualizar de advisory a bloqueante.
  - pendiente (spike: requiere datos de trafico real de produccion para fijar el valor; el mecanismo ya soporta advisory → bloqueante via `vars.STAGE10_CANARY_MIN_REQUESTS`).
- [x] 2.1 Smoke test del AnalysisRun con datos vacios -> fail.
- [x] 3.1 actionlint.
- [x] 3.2 openspec validate cd-stage10-canary-analysis-rollback --strict.
- [x] 4.1 Actualizar docs/traceability/cd-stage10-canary-analysis-rollback.md.
