# Tasks - cd-stage11-observability-stack

## 1. Setup

- [ ] 1.1 Provision Prometheus with retention.time=30d and retention.size=80% disk on the chosen compute target (ECS/EC2); verify flags applied
- [ ] 1.2 Provision OTel collector and Grafana; verify dashboards render
- [ ] 1.3 Wire OpenTelemetry instrumentation for server metrics/logs/traces; verify metrics endpoint
- [ ] 1.4 Wire OpenTelemetry instrumentation for client (web) metrics/traces; verify export
- [ ] 1.5 Document retention sizing formula (seconds × samples/s × 1-2 bytes) in docs
- [ ] 1.6 Wire alerting baseline thresholds from Stage 8 baseline.json; verify thresholds applied

## 2. Verificación

- [ ] 2.1 Run openspec validate cd-stage11-observability-stack --strict
- [ ] 2.2 Update docs/traceability/cd-stage11-observability-stack.md
- [ ] 2.3 Record hosting decision (self-host vs Grafana Cloud) in design.md
- [ ] 2.4 Document and test rollback (revert retention flags) in staging
