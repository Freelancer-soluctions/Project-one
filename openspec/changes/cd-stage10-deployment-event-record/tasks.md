- [ ] 1.1 Crear job cd-stage10-deployment-event-record en deploy.yml con if: always(), needs:[cd-stage10-production-smoke, cd-stage10-immutable-release]. (Se ejecuta tras el release para capturar el resultado de gh release verify.)
- [ ] 1.2 Implementar creacion de deployment via Deployments API (required_contexts: [], auto_merge: false).
- [ ] 1.3 Implementar transiciones de estado in_progress -> success/failure/inactive.
- [ ] 1.4 Implementar captura de todos los campos del record (incl. SHA anterior, ref Stage 9, AnalysisRun, plan IaC, EXPAND, smoke, marcas).
- [ ] 1.5 Implementar procedencia condicional (attestation si publico/Enterprise Cloud; si no digest+SHA-256).
- [ ] 1.6 Implementar copia duradera a Stage 9 archive / Stage 11 export (90 dias).
- [ ] 1.7 Implementar change record linkage (PR/issue + ref Stage 9).
- [ ] 2.1 Smoke test: deploy success -> record success con todos los campos.
- [ ] 2.2 Smoke test: deploy failure -> record failure (if: always).
- [ ] 3.1 actionlint.
- [ ] 3.2 openspec validate cd-stage10-deployment-event-record --strict.
- [ ] 1.8 Declarar membership en stage10-deploy-governance (registro/needs escribe solo el owner topology).
      2.3 Unit tests: procedencia condicional (publico vs privado) y campos obligatorios.
      4.1 Actualizar docs/traceability/cd-stage10-deployment-event-record.md.
