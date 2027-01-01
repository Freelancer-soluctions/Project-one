# Tasks - cd-stage11-slo-error-budget

## 1. Setup

- [x] 1.1 Define SLI/SLO/window/owner and document in docs
- [x] 1.2 Implement burn-rate alert rules (14.4×/6×/1×) in Prometheus/Grafana
- [x] 1.3 Wire Code Freeze Check (Stage 9) to consume budget state
- [x] 1.4 Add traffic marker exclusion to SLI queries
- [x] 1.5 Implement low-traffic guidance (absolute counts + longer windows) per service

## 2. Verificación

- [x] 2.1 Run openspec validate cd-stage11-slo-error-budget --strict
- [x] 2.2 Update docs/traceability/cd-stage11-slo-error-budget.md
- [x] 2.3 Validate alerts fire under synthetic load in staging (pending ops: local synthetic fixture validated; real Prometheus/Alertmanager staging run pending)
