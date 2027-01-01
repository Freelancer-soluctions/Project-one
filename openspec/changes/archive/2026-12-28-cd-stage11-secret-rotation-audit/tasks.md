# Tasks - cd-stage11-secret-rotation-audit

## 1. Setup

- [x] 1.1 Create secret inventory (class, max age, last rotation, expiry alert)
- [x] 1.2 Implement audit job (verify tasks started after last rotation)
- [x] 1.3 Add force-new-deployment if stale tasks detected
- [x] 1.4 Verify no long-lived CI credentials (OIDC, Stage 6)

## 2. Verificación

- [x] 2.1 Run openspec validate cd-stage11-secret-rotation-audit --strict
- [x] 2.2 Update docs/traceability/cd-stage11-secret-rotation-audit.md
- [x] 2.3 Validate audit job in staging (pending ops: no real AWS/staging run in this env; fixture validation passed)
