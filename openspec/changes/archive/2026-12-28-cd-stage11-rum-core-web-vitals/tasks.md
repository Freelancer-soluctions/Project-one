# Tasks - cd-stage11-rum-core-web-vitals

## 1. Setup

- [x] 1.1 Integrate web-vitals library in apps/client
- [x] 1.2 Configure Grafana Faro endpoint (or own endpoint)
- [x] 1.3 Enforce privacy defaults (no PII/cookies; consent for user meta)
- [x] 1.4 Add conditional activation on FRONTEND_ENABLED
- [x] 1.5 Verify Grafana Faro free-tier quota (50k sessions) and document
- [x] 1.6 Add skip-path test for Frontend disabled scenario

## 2. Verificación

- [x] 2.1 Run openspec validate cd-stage11-rum-core-web-vitals --strict
- [x] 2.2 Update docs/traceability/cd-stage11-rum-core-web-vitals.md
- [x] 2.3 Validate RUM data flows in staging with frontend enabled (pending ops: no live Faro/staging collector in this env; local flow validated)
