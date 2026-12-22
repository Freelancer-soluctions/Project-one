# Tasks - cd-stage11-uptime-sla-reporting

## 1. Setup

- [ ] 1.1 Configure external watchdog provider (Healthchecks.io/Better Stack) and document provider + ToS verification in design.md
- [ ] 1.2 Wire heartbeat ping into synthetic-monitoring.yml with tolerance > schedule delay
- [ ] 1.3 Define uptime window/computation from real traffic

## 2. Verificación

- [ ] 2.1 Run openspec validate cd-stage11-uptime-sla-reporting --strict
- [ ] 2.2 Update docs/traceability/cd-stage11-uptime-sla-reporting.md
- [ ] 2.3 Validate watchdog alerts on missed run in staging
