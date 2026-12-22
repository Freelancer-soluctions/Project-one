# Tasks - cd-stage11-slo-error-budget

## 1. Setup

- [ ] 1.1 Define SLI/SLO/window/owner and document in docs
- [ ] 1.2 Implement burn-rate alert rules (14.4×/6×/1×) in Prometheus/Grafana
- [ ] 1.3 Wire Code Freeze Check (Stage 9) to consume budget state
- [ ] 1.4 Add traffic marker exclusion to SLI queries
- [ ] 1.5 Implement low-traffic guidance (absolute counts + longer windows) per service

## 2. Verificación

- [ ] 2.1 Run openspec validate cd-stage11-slo-error-budget --strict
- [ ] 2.2 Update docs/traceability/cd-stage11-slo-error-budget.md
- [ ] 2.3 Validate alerts fire under synthetic load in staging
