# Tasks - cd-stage10-production-smoke

- [ ] 1.1 Crear job testing-production-smoke en deploy.yml (Stage 10 TESTING) con needs:[cd-stage10-cdn-invalidation], if: always() + precondicion explicita (100% promovido Y paso CDN completado). Semantica: un fallo advisory de CDN no salta ni bloquea falsamente el gate.
- [ ] 1.2 Configurar Playwright --grep @smoke-prod con retries:0, trace:retain-on-failure, reporter JUnit.
- [ ] 1.3 Implementar guard estatico anti-escritura (falla el job si el spec contiene acciones de escritura).
- [ ] 1.4 Configurar identidad dedicada de solo lectura (secretos de repo) y trafico marcado (header/User-Agent).
- [ ] 1.5 Configurar timeout total 2-5 min y fail-fast.
- [ ] 1.6 Capturar JUnit + traces como artifact y referenciarlos en el Deployment event record.
- [ ] 1.7 Implementar trigger de rollback [FF] en fallo (blue-green scaleDownDelaySeconds; canary probado en staging).
- [ ] 1.8 Enganchar el veredicto a deploy-production.needs via stage10-deploy-testing (mode del agregador), sin crear ciclo.
- [ ] 2.1 Smoke test del job con @smoke-prod valido -> PASS.
- [ ] 2.2 Smoke test con spec de escritura -> FAIL (guard).
- [ ] 2.3 Smoke test con fallo -> trigger rollback.
- [ ] 3.1 actionlint sobre deploy.yml.
- [ ] 3.2 openspec validate cd-stage10-production-smoke --strict.
- [ ] 4.1 Actualizar docs/traceability/cd-stage10-production-smoke.md.
