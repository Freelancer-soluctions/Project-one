- [ ] 1.1 Crear job cd-stage10-dora-capture en deploy.yml con if: always(), needs:[cd-stage10-deployment-event-record]. El job es best-effort: siempre exit 0; fallos se reportan como warning (advisory).
- [ ] 1.2 Implementar emision de eventos: frecuencia, lead time (SHA anterior), marcas rollback/hotfix.
- [ ] 1.3 Documentar contrato de eventos para Stage 11 (cd-stage11-dora-export).
- [ ] 2.1 Smoke test: eventos emitidos con campos correctos.
- [ ] 3.1 actionlint.
- [ ] 3.2 openspec validate cd-stage10-dora-capture --strict.
- [ ] 1.4 Declarar membership en stage10-deploy-governance (registro/needs escribe solo el owner topology).
      2.2 Unit tests: emision de eventos (frecuencia, lead time, marcas).
      4.1 Actualizar docs/traceability/cd-stage10-dora-capture.md.
