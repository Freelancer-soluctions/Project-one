# Tasks - ci-stage11-business-kpi-monitoring

## 1. Setup

- [x] 1.1 Define ERP process-health counters (no PII) per design KPI set
- [x] 1.2 Reconcile docs/ci-cd/ci-cd-pipeline-empresarial.md §23.3 Business KPI line with ERP process-health definition
- [x] 1.3 Add no-PII verification (review counter labels)
- [x] 1.4 Implement counters in app with minimal labels
- [x] 1.5 Exclude smoke-marked traffic from KPI queries
- [x] 1.6 Create KPI dashboard in Grafana (manual/infra step, not tracked in code)

## 2. Verificación

- [x] 2.1 Run openspec validate ci-stage11-business-kpi-monitoring --strict
- [x] 2.2 Update docs/traceability/ci-stage11-business-kpi-monitoring.md
- [ ] 2.3 Validate KPIs populate in staging (requires deploy)
