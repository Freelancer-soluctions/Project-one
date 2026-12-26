# RTM — ci-stage11-business-kpi-monitoring

Change: `openspec/changes/ci-stage11-business-kpi-monitoring/`
Doc: `docs/ci-cd/ci-cd-pipeline-empresarial.md` §23.3

| Requisito                                          | Escenario                                  | Task     | Código                                                                | Prueba                                                          | Evidencia |
| -------------------------------------------------- | ------------------------------------------ | -------- | --------------------------------------------------------------------- | --------------------------------------------------------------- | --------- |
| ERP process-health counters definidos (sin PII)    | Contador faltante → falla                  | 1.1, 1.4 | `apps/server/src/socket/monitor/business-kpi-metrics.ts` (4 counters) | `business-kpi-monitoring.mjs verify`                            | PASS      |
| Labels mínimos (module/type/role + traffic_marker) | Label faltante → falla                     | 1.1, 1.4 | `business-kpi-metrics.ts` (labelNames)                                | `business-kpi-monitoring.mjs verify` (minimalLabels)            | PASS      |
| No-PII (sin labels prohibidos)                     | PII detectado → falla                      | 1.3      | `business-kpi-monitoring.mjs` (FORBIDDEN_LABELS)                      | `business-kpi-monitoring.mjs verify` (noPii)                    | PASS      |
| Exclusión de smoke traffic                         | traffic_marker ausente → falla             | 1.5      | `business-kpi-metrics.ts` (traffic_marker label)                      | `business-kpi-monitoring.mjs verify` (smokeExclusion)           | PASS      |
| Reconciliación docs §23.3                          | Línea actualizada a ERP process-health     | 1.2      | `docs/ci-cd/ci-cd-pipeline-empresarial.md` §23.3                      | Revisión manual                                                 | Verde     |
| Validación OpenSpec                                | `--strict`                                 | 2.1      | `openspec/changes/ci-stage11-business-kpi-monitoring/`                | `openspec validate ci-stage11-business-kpi-monitoring --strict` | Verde     |
| RTM                                                | Trazabilidad requisito -> código -> prueba | 2.2      | `docs/traceability/ci-stage11-business-kpi-monitoring.md`             | Este documento                                                  | —         |

## Notas

- Change ADVISORY (dashboard/reporting only); excluido de agregadores stage11-monitoring/stage11-complete.
- Grafana dashboard creation (task 1.6) is a manual/infra step not tracked in code.
- Validación de KPIs en staging (task 2.3) requiere deploy.
