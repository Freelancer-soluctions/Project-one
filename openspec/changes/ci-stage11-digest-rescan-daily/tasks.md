# Tasks - ci-stage11-digest-rescan-daily

## 1. Implementación

- [x] 1.1 Crear .github/workflows/trivy-digest-daily.yml (cron diario) - ya creado
- [x] 1.2 Configurar Trivy HIGH/CRITICAL blocking
- [ ] 1.3 Contar minutos en ci-budget-cross-stage — pendiente (depende del change `ci-budget-cross-stage`; entrada `budgetEntry` con ~150 min/mes lista en `scripts/ci/digest-rescan.mjs`)

## 2. Verificación

- [ ] 2.1 Ejecutar rescan; verificar blocking on CVE — pendiente (sin credenciales AWS/ECR ni imagen desplegada en este entorno)
- [x] 2.2 openspec validate ci-stage11-digest-rescan-daily
- [x] 2.3 Actualizar docs/traceability/ci-stage11-digest-rescan-daily.md
