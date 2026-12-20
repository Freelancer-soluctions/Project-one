# Tasks - cd-stage11-audit-trail-export

## 1. Setup

- [ ] 1.1 Consume S3 Object Lock bucket from cd-stage11-evidence-retention (do not create here)
- [ ] 1.2 Implement polling export (GitHub audit log + runs + evidence)
- [ ] 1.3 Generate SHA-256 manifest per export
- [ ] 1.4 Add periodic recovery test + hash verification

## 2. Verificación

- [ ] 2.1 Run openspec validate cd-stage11-audit-trail-export --strict
- [ ] 2.2 Update docs/traceability/cd-stage11-audit-trail-export.md
- [ ] 2.3 Validate export + recovery in staging
