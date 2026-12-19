# Tasks - ci-stage11-digest-rescan-daily

## 1. Implementación

- [ ] 1.1 Crear .github/workflows/trivy-digest-daily.yml (cron diario) - ya creado
- [ ] 1.2 Configurar Trivy HIGH/CRITICAL blocking
- [ ] 1.3 Contar minutos en ci-budget-cross-stage

## 2. Verificación

- [ ] 2.1 Ejecutar rescan; verificar blocking on CVE
- [ ] 2.2 openspec validate ci-stage11-digest-rescan-daily
- [ ] 2.3 Actualizar docs/traceability/ci-stage11-digest-rescan-daily.md
