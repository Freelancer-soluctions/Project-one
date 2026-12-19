- [ ] 1.1 Crear job cd-stage10-immutable-release en deploy.yml con needs:[cd-stage10-production-smoke], if: needs.cd-stage10-production-smoke.result == 'success' (gate = smoke PASS, no el record).
- [ ] 1.2 Implementar gh release create --draft (tag del commit).
- [ ] 1.3 Adjuntar assets (notas de version, SBOM, manifiesto).
- [ ] 1.4 Publicar el release (salir de draft).
- [ ] 1.5 Ejecutar gh release verify TAG y gh release verify-asset -> resultado al record.
- [ ] 1.6 Configurar Stage 5 release.config.mjs con @semantic-release/github draftRelease: true.
- [ ] 2.1 Smoke test: smoke PASS -> release publicado con assets.
- [ ] 2.2 Smoke test: smoke FAIL -> release no publicado.
- [ ] 3.1 actionlint.
- [ ] 3.2 openspec validate cd-stage10-immutable-release --strict.
- [ ] 1.7 Declarar membership en stage10-deploy-governance (registro/needs escribe solo el owner topology).
      2.2 Unit tests: verify/verify-asset happy + fail.
      4.1 Actualizar docs/traceability/cd-stage10-immutable-release.md.
