# Tasks - cd-stage10-deploy-aggregator-topology

- [ ] 1.1 Añadir modos stage10-deploy-\* (8 modos, incl. stage10-deploy-governance) en scripts/ci/stage-aggregator-verdict.mjs.
- [ ] 1.1b Documentar y verificar el mapeo job->modo para los 12 jobs (incl. testing-production-smoke, deployment-event-record, immutable-release, dora-capture) (incl. testing-production-smoke, traffic-router, roll-forward-hotfix).
- [ ] 1.2 Añadir jobs agregador stage10-deploy-\* en deploy.yml con if:always(), timeout-minutes:5.
- [ ] 1.3 Enganchar deploy-production.needs a los agregadores.
- [ ] 1.4 Verificacion de ciclo (script/test).
- [ ] 2.1 Unit tests stage-aggregator-verdict.test.mjs para los nuevos modos.
- [ ] 3.1 actionlint.
- [ ] 3.2 openspec validate cd-stage10-deploy-aggregator-topology --strict.
- [ ] 4.1 Actualizar docs/traceability/cd-stage10-deploy-aggregator-topology.md.
