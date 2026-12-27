# Tasks - ci-stage11-cloudwatch-alarms

## 1. Setup

- [x] 1.1 Provision ALB alarms (5) via IaC; verify active
- [x] 1.2 Provision RDS alarms (5) via IaC; verify active
- [x] 1.3 Create SNS topic and subscribe notification target; verify delivery (pre-existente via incident-response-alerting)
- [x] 1.4 Document chosen metric set and free-tier usage

## 2. Verificación

- [x] 2.1 Run openspec validate ci-stage11-cloudwatch-alarms --strict
- [x] 2.2 Update docs/traceability/ci-stage11-cloudwatch-alarms.md
- [ ] 2.3 Validate alarms fire under induced condition in staging (requires deploy)
