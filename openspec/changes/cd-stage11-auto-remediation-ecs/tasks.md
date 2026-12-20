# Tasks - cd-stage11-auto-remediation-ecs

## 1. Setup

- [ ] 1.1 Declare container healthCheck in task definition (IaC)
- [ ] 1.2 Configure ALB target group health check
- [ ] 1.3 Verify ECS scheduler replacement + crash-loop throttle in staging
- [ ] 1.4 Add crash-loop/churn alert (threshold defined in design)
- [ ] 1.6 Register no-AWS conditional skip with ci-stage11-aggregator-topology (DISABLED_JOBS/topology map)
- [ ] 1.7 Document workflow_dispatch dispatch-only semantics vs aggregator skip handling
- [ ] 1.5 Add assisted actions (rollback, flag-off, force scale) via workflow_dispatch with audit

## 2. Verificación

- [ ] 2.1 Run openspec validate cd-stage11-auto-remediation-ecs --strict
- [ ] 2.2 Update docs/traceability/cd-stage11-auto-remediation-ecs.md
- [ ] 2.3 Validate assisted action execution in staging
