# RTM — cd-stage11-synthetic-activation

Change: `openspec/changes/cd-stage11-synthetic-activation/`
Doc: `docs/ci-cd/stage11-synthetic-activation.md`

| Requisito                                         | Escenario                                     | Task | Código                                                                                                              | Prueba                                                                                                                                   | Evidencia                                               |
| ------------------------------------------------- | --------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Synthetic monitoring activation owned by Stage 11 | Workflow programado cada 6 h, gate var        | 1.1  | `.github/workflows/synthetic-monitoring.yml` (`schedule` con `0 */6 * * *` activo, job `monitoring-synthetic-scan`) | `scripts/ci/synthetic-monitoring-activation.test.mjs` (cron activo, workflow_dispatch, `--grep @smoke`)                                  | `node scripts/ci/synthetic-monitoring-probe.mjs` exit 0 |
| Var disabled -> no cron execution                 | `vars.SYNTHETIC_MONITORING_ENABLED != 'true'` | 1.2  | `.github/workflows/synthetic-monitoring.yml` (`if: vars.SYNTHETIC_MONITORING_ENABLED == 'true'`)                    | `synthetic-monitoring-activation.test.mjs` (gate presente); `synthetic-monitoring-probe.test.mjs` (`fails closed when gate ... missing`) | Variable de repo pendiente de configurar en GitHub      |
| Var enabled -> cron runs every 6 h (~600 min/mes) | Cadencia 6 h dentro del presupuesto           | 1.3  | `.github/workflows/synthetic-monitoring.yml` (`0 */6 * * *`)                                                        | `synthetic-monitoring-activation.test.mjs` (4 runs/día, 600 min/mes); `parseCronRunsPerDay`                                              | Probe: `4 runs/día, ~600 min/mes`                       |
| Checkly Hobby no es para producción               | Decisión documentada                          | 1.1  | `docs/ci-cd/stage7-governance.md` §2, `docs/ci-cd/stage11-synthetic-activation.md`                                  | `synthetic-monitoring-activation.test.mjs` (workflow sin Checkly)                                                                        | No se usa Checkly                                       |
| Ejecutar workflow manual; verificar cron          | Run manual + cron programado                  | 2.1  | `.github/workflows/synthetic-monitoring.yml` (`workflow_dispatch`, `schedule`)                                      | Pendiente (sin ejecución real de GitHub Actions en este entorno)                                                                         | Pendiente                                               |
| Validación OpenSpec                               | `openspec validate --strict`                  | 2.2  | `openspec/changes/cd-stage11-synthetic-activation/`                                                                 | `npx openspec validate cd-stage11-synthetic-activation --strict`                                                                         | Verde                                                   |
| RTM actualizado                                   | Este archivo                                  | 2.3  | `docs/traceability/cd-stage11-synthetic-activation.md`                                                              | Revisión                                                                                                                                 | Este archivo                                            |

## Notas

- La cadencia y el gate se verificaron con el probe real
  (`synthetic-monitoring-probe.mjs` exit 0) y Vitest.
- La variable `SYNTHETIC_MONITORING_ENABLED=true` y la ejecución manual del
  workflow en GitHub Actions no se pudieron hacer en este entorno.
- El scaffolding completo (reutilización de `@smoke`, fixtures aislados,
  navegadores, artifact `if: failure()`) lo cubre `ci-stage7-synthetic-monitoring`.
