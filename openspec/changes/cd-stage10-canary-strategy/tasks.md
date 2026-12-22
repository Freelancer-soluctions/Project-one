# Tasks - cd-stage10-canary-strategy

- [x] 1.1 Crear manifiestos Argo Rollouts (Rollout CRD) canary por servicio.
- [x] 1.2 Añadir job cd-stage10-canary-strategy en deploy.yml con needs:[cd-stage10-db-expand], if: success().
- [x] 1.3 Implementar registro de estrategia por servicio (blue-green/rolling opt-in).
- [ ] 2.1 Validar manifiestos con kubeval/argo-rollouts lint.
  - pendiente (kubeval y `kubectl argo rollouts lint` requieren cluster Argo Rollouts / CLI no instalado en este entorno; el gate hace validacion estatica de manifiestos).
- [x] 3.1 actionlint.
- [x] 3.2 openspec validate cd-stage10-canary-strategy --strict.
- [x] 4.1 Actualizar docs/traceability/cd-stage10-canary-strategy.md.
