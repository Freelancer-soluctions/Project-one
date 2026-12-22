# Tasks - cd-stage10-iac-apply

- [x] 1.1 Crear scripts/ci/iac-apply-prod.mjs (detect-change, plan-out, show, apply-saved, destroy-gate).
- [x] 1.2 Añadir job cd-stage10-iac-apply en deploy.yml con needs:[cd-stage10-deploy-preconditions], if: success().
- [x] 1.3 Configurar artifact plan.tfplan + evidencia show.
- [x] 1.4 Implementar gate destroy/replace (workflow_dispatch/environment).
- [x] 2.1 Unit tests: no-change -> N/A; apply saved -> ok; destroy -> pause; missing plan -> fail.
- [x] 3.1 actionlint.
- [x] 3.2 openspec validate cd-stage10-iac-apply --strict.
- [x] 4.1 Actualizar docs/ci-cd/stage-6-iac-terraform.md (seccion produccion).
