# Tasks - cd-stage10-iac-apply

- [ ] 1.1 Crear scripts/ci/iac-apply-prod.mjs (detect-change, plan-out, show, apply-saved, destroy-gate).
- [ ] 1.2 Añadir job cd-stage10-iac-apply en deploy.yml con needs:[cd-stage10-deploy-preconditions], if: success().
- [ ] 1.3 Configurar artifact plan.tfplan + evidencia show.
- [ ] 1.4 Implementar gate destroy/replace (workflow_dispatch/environment).
- [ ] 2.1 Unit tests: no-change -> N/A; apply saved -> ok; destroy -> pause; missing plan -> fail.
- [ ] 3.1 actionlint.
- [ ] 3.2 openspec validate cd-stage10-iac-apply --strict.
- [ ] 4.1 Actualizar docs/ci-cd/stage-6-iac-terraform.md (seccion produccion).
