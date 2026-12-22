# Tasks - ci-stage11-cloudwatch-alarms

## 1. Setup

- [ ] 1.1 Provision ALB alarms (5) via IaC; verify active
- [ ] 1.2 Provision RDS alarms (5) via IaC; verify active
- [ ] 1.3 Create SNS topic and subscribe notification target; verify delivery
- [ ] 1.4 Document chosen metric set and free-tier usage

## 2. Verificación

- [ ] 2.1 Run openspec validate ci-stage11-cloudwatch-alarms --strict
- [ ] 2.2 Update docs/traceability/ci-stage11-cloudwatch-alarms.md
- [ ] 2.3 Validate alarms fire under induced condition in staging
