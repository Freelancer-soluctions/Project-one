# Tasks - cd-stage10-canary-strategy

- [ ] 1.1 Crear manifiestos Argo Rollouts (Rollout CRD) canary por servicio.
- [ ] 1.2 Añadir job cd-stage10-canary-strategy en deploy.yml con needs:[cd-stage10-db-expand], if: success().
- [ ] 1.3 Implementar registro de estrategia por servicio (blue-green/rolling opt-in).
- [ ] 2.1 Validar manifiestos con kubeval/argo-rollouts lint.
- [ ] 3.1 actionlint.
- [ ] 3.2 openspec validate cd-stage10-canary-strategy --strict.
- [ ] 4.1 Actualizar docs/traceability/cd-stage10-canary-strategy.md.
