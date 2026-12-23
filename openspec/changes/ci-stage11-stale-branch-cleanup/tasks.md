# Tasks - ci-stage11-stale-branch-cleanup

## 1. Setup

- [ ] 1.1 Enable auto-delete head branches setting (verify not blocked by rulesets) — pendiente (requiere token admin Administration: write; automatizado con `--enable-auto-delete` + job manual `enable_auto_delete=true`, estado `blockedByRulesets` y PATCH probados con mock)
- [x] 1.2 Implement stale branch cleanup job (dry-run first, exclude protected)
- [x] 1.3 Add notification of deleted branches

## 2. Verificación

- [x] 2.1 Run openspec validate ci-stage11-stale-branch-cleanup --strict
- [x] 2.2 Update docs/traceability/ci-stage11-stale-branch-cleanup.md
- [ ] 2.3 Validate cleanup in staging (dry-run) — pendiente (requiere repo/GitHub API real en este entorno; dry-run local con fixture verificado)
