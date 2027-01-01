# Tasks - cd-stage10-roll-forward-hotfix

- [x] 1.1 Documentar la regla de decision en docs/ci-cd/ (y en el job).
- [x] 1.2 Añadir job cd-stage10-roll-forward-policy-check (determinista: aplica la regla de decision y emite PASS/FAIL) como member de stage10-deploy-analysis.
- [x] 1.3 Añadir job cd-stage10-roll-forward-hotfix (manual, workflow_dispatch) en deploy.yml para ejecucion.
- [x] 1.3b Reutilizar cd-stage9-acceptance-verification ruta hotfix (checklist reducido + post-revision).
- [x] 2.1 Smoke test de la regla (casos rollback vs roll-forward).
- [x] 3.1 actionlint.
- [x] 3.2 openspec validate cd-stage10-roll-forward-hotfix --strict.
- [x] 4.1 Actualizar docs/traceability/cd-stage10-roll-forward-hotfix.md.
