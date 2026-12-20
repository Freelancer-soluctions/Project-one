# Tasks - cd-stage11-compute-validity

## 1. Setup

- [ ] 1.1 Spike: verificar factibilidad (ECS Fargate vs EKS/managed nodes); documentar decisión (P0)
- [ ] 1.2 Implement node/AMI age check per runtime (cond. a 1.1)
- [ ] 1.3 Add task retirement event alert (AWS Health)
- [ ] 1.4 Add standalone task lifetime check

## 2. Verificación

- [ ] 2.1 Run openspec validate cd-stage11-compute-validity --strict
- [ ] 2.2 Update docs/traceability/cd-stage11-compute-validity.md
- [ ] 2.3 Validate check in staging
