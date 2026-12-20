# Tasks - cd-stage11-incident-response-alerting

## 1. Setup

- [ ] 1.1 Select free-tier incident response tool (JSM/PagerDuty/Grafana IRM) and document decision
- [ ] 1.2 Provision on-call schedule + escalation policy + routing rule
- [ ] 1.3 Wire SNS from CloudWatch alarms to the chosen tool
- [ ] 1.4 Define SEV1-SEV4 severity classification
- [ ] 1.5 Define incident roles (IC, Comunicaciones, Operaciones)
- [ ] 1.6 Document SMS paging decision for Colombia
- [ ] 1.7 Write runbook per MONITORING alert (burn-rate, Falco, uptime, crash loop)
- [ ] 1.8 Define CI verification mechanism for on-call provisioning (API/health check or attestation)

## 2. Verificación

- [ ] 2.1 Run openspec validate cd-stage11-incident-response-alerting --strict
- [ ] 2.2 Update docs/traceability/cd-stage11-incident-response-alerting.md
- [ ] 2.3 Validate notification delivery in staging
