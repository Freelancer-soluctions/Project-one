# RTM — ci-stage11-digest-rescan-daily

Change: `openspec/changes/ci-stage11-digest-rescan-daily/`
Doc: `docs/ci-cd/stage11-digest-rescan-daily.md`

| Requisito                                  | Escenario                                       | Task | Código                                                                                                                                                                 | Prueba                                                                                                             | Evidencia                                                     |
| ------------------------------------------ | ----------------------------------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| Daily digest rescan with Trivy             | Cron diario (`0 3 * * *`) + `workflow_dispatch` | 1.1  | `.github/workflows/trivy-digest-daily.yml` (job `trivy-digest-daily`; resuelve digests desplegados de ECS staging+prod con `scripts/ci/digest-rescan.mjs --check-ref`) | `scripts/ci/digest-rescan.test.mjs` (cron diario, workflow_dispatch, ECS staging+producción, refs por digest)      | Workflow creado y validado con `actionlint`                   |
| Trivy HIGH/CRITICAL blocking               | CVE HIGH/CRITICAL encontrado -> fail            | 1.2  | `.github/workflows/trivy-digest-daily.yml` (dos pasos `aquasecurity/trivy-action` SHA-pinned, `severity: HIGH,CRITICAL`, `exit-code: 1`, `ignore-unfixed: true`)       | `digest-rescan.test.mjs` (Trivy action pinned, severidades, exit-code, `scan-type: image`, `image-ref` por digest) | `trivy-staging.sarif`, `trivy-prod.sarif` en artifact 90 días |
| Minutos contados en ci-budget-cross-stage  | ~5 min/día ≈ 150 min/mes                        | 1.3  | `scripts/ci/digest-rescan.mjs` (`computeRescanBudget`, `budgetEntry`); workflow con comentario `150 min/mes` y `ci-budget-cross-stage`                                 | `digest-rescan.test.mjs` (1 run/día, 5 min/día, 150 min/mes, `withinBudget`, `budgetEntry`)                        | `node scripts/ci/digest-rescan.mjs --budget` → 150 min/mes    |
| Ejecutar rescan; verificar blocking on CVE | Run real contra ECR + fallo con CVE             | 2.1  | Workflow + Trivy action                                                                                                                                                | Pendiente (sin credenciales AWS/ECR ni imagen desplegada en este entorno; solo tests y `actionlint`)               | Pendiente                                                     |
| Validación OpenSpec                        | `openspec validate --strict`                    | 2.2  | `openspec/changes/ci-stage11-digest-rescan-daily/`                                                                                                                     | `npx openspec validate ci-stage11-digest-rescan-daily --strict`                                                    | Verde                                                         |
| RTM actualizado                            | Este archivo                                    | 2.3  | `docs/traceability/ci-stage11-digest-rescan-daily.md`                                                                                                                  | Revisión                                                                                                           | Este archivo                                                  |

## Notas

- Task 1.3 deja la entrada de presupuesto (`budgetEntry`) lista, pero el guard
  `ci-budget-cross-stage` todavía no está implementado en este cambio (es otro
  change); cuando exista, debe incluir la entrada `trivy-digest-daily`
  (150 min/mes).
- El rescan real contra ECR/ECS no se pudo ejecutar en este entorno. Trivy
  blocking se verificó por configuración del workflow
  (`severity: HIGH,CRITICAL`, `exit-code: 1`) y el script valida las refs.
- Sin `vars.AWS_ROLE_ARN` o `vars.AWS_ACCOUNT_ID`, el job falla en cerrado.
