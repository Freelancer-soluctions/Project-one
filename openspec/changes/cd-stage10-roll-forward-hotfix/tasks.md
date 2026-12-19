# Tasks - cd-stage10-roll-forward-hotfix

- [ ] 1.1 Documentar la regla de decision en docs/ci-cd/ (y en el job).
- [ ] 1.2 Añadir job cd-stage10-roll-forward-policy-check (determinista: aplica la regla de decision y emite PASS/FAIL) como member de stage10-deploy-analysis.
- [ ] 1.3 Añadir job cd-stage10-roll-forward-hotfix (manual, workflow_dispatch) en deploy.yml para ejecucion.
- [ ] 1.3 Reutilizar cd-stage9-acceptance-verification ruta hotfix (checklist reducido + post-revision).
- [ ] 2.1 Smoke test de la regla (casos rollback vs roll-forward).
- [ ] 3.1 actionlint.
- [ ] 3.2 openspec validate cd-stage10-roll-forward-hotfix --strict.
- [ ] 4.1 Actualizar docs/traceability/cd-stage10-roll-forward-hotfix.md.
