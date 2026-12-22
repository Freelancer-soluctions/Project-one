# Tasks - cd-stage9-approval-workflow-dispatch

## 1. Implementación

- [x] 1.1 Crear .github/workflows/stage9-approval-gate.yml (workflow_dispatch, allowlist) - ya creado; validación de allowlist implementada con `scripts/ci/stage9-approval.mjs` (fail-closed) + artifact `evidence-stage9-approval-<run_id>`.
- [x] 1.2 Comentar environment: production en deploy.yml (ya aplicado).
- [ ] 1.3 Configurar vars.STAGE9_APPROVER_ALLOWLIST — pendiente (configuración externa en GitHub Settings → Secrets and variables → Actions → Variables; sin la variable el gate falla cerrado).

## 2. Verificación

- [ ] 2.1 Ejecutar gate manual; verificar aprobador validado — pendiente (sin ejecución de GitHub Actions en este entorno; lógica cubierta por unit tests y CLI).
- [x] 2.2 openspec validate cd-stage9-approval-workflow-dispatch.
- [x] 2.3 Actualizar docs/traceability/cd-stage9-approval-workflow-dispatch.md.
