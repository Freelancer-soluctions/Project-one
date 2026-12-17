# RTM — ci-stage7-ci-budget-guard

Change: `openspec/changes/ci-stage7-ci-budget-guard/`
Contrato: `docs/ci-cd/stage7-governance.md` §1

| Requisito                  | Escenario                   | Task     | Código                                                                            | Prueba                                                         | Evidencia                               |
| -------------------------- | --------------------------- | -------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------- | --------------------------------------- |
| Budget verification job    | Job existe                  | 1.1      | `.github/workflows/deploy.yml` (`governance-ci-budget-check`)                     | Inspección de workflow + `actionlint`                          | Job en Stage 7                          |
| Budget verification job    | Job bloqueante              | 1.1, 1.7 | `deploy.yml` (`testing-e2e-regression.needs`, `stage7-testing-complete.needs`)    | `stage-aggregator-verdict.test.mjs` (`stage7-testing`)         | Agregador estricto                      |
| Redondeo de minutos        | 3.2 min → 4 min             | 1.4      | `scripts/ci/ci-budget-guard.mjs` (`roundUpMinutes`, `billableMinutesFromMs`)      | `scripts/ci/ci-budget-guard.test.mjs`                          | `rounds 3.2 minutes up to 4`            |
| Detección de agotamiento   | Presupuesto agotado → falla | 1.5      | `ci-budget-guard.mjs` (`evaluateCiBudget`)                                        | `ci-budget-guard.test.mjs` (`fails closed when ... exhausted`) | Exit 1 fail-closed                      |
| Repo público               | Pasa automáticamente        | 1.2, 1.6 | `ci-budget-guard.mjs` (`runBudgetGuard`, `evaluateCiBudget`)                      | `ci-budget-guard.test.mjs` (`passes public repos ...`)         | Exit 0 pass-through                     |
| Repo privado               | Umbral $12/mes ≈ 2.000 min  | 1.5      | `ci-budget-guard.mjs` (`PRIVATE_MONTHLY_BUDGET_USD`, `PRIVATE_MONTHLY_MINUTES`)   | `ci-budget-guard.test.mjs` (`applies the private threshold`)   | `limitMinutes = 2000`                   |
| Fuente de datos API GH     | Visibilidad + uso mensual   | 1.3      | `ci-budget-guard.mjs` (`detectRepoVisibility`, `fetchMonthlyUsedMinutes`)         | `ci-budget-guard.test.mjs` (`GitHub API data source`)          | API repo + org/user billing             |
| Gate preventivo            | Antes de E2E regression     | 1.7      | `deploy.yml` (`testing-e2e-regression.needs`, `monitoring-synthetic-probe.needs`) | Inspección de workflow                                         | Regresión no corre si presupuesto falla |
| Mitigación / re-evaluación | Repo pasa a privado         | 2.5      | `docs/ci-cd/stage7-governance.md` §1                                              | Revisión de documento                                          | Documentado                             |
| Validación OpenSpec        | `--strict`                  | 2.1      | `openspec/changes/ci-stage7-ci-budget-guard/`                                     | `openspec validate ci-stage7-ci-budget-guard --strict`         | Verde                                   |

## Notas

- `Test in public repo` (task 2.2) se verificó con el unit test de pass-through;
  no hubo ejecución real del workflow en un repo público en este entorno.
- El override `vars.CI_USAGE_MINUTES` mitiga tokens sin permiso de billing en
  repos privados; sin override y con API fallida, el guard falla en cerrado.
