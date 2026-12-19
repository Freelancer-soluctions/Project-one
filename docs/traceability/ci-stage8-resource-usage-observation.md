# RTM — ci-stage8-resource-usage-observation

Change: `openspec/changes/ci-stage8-resource-usage-observation/`
Contrato: `docs/ci-cd/stage8-resource-usage-observation.md`

| Requisito                                                 | Escenario                            | Task     | Código                                                                                                                                                                    | Prueba                                                            | Evidencia                                      |
| --------------------------------------------------------- | ------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------- |
| Observación de uso de recursos sin gate                   | Sin threshold ni bloqueo             | 1.1      | `scripts/ci/resource-usage.mjs` (`buildResourceObservation`: `gate: 'none'`, `thresholds: null`, exit 0), `deploy.yml` (job fuera de `stage8-performance-complete.needs`) | `resource-usage.test.mjs` (no gate, fuera del agregador)          | `resource-usage.json`                          |
| CPU/memoria por pod vía metrics-server                    | Muestreo durante corridas → artifact | 1.1, 1.2 | `deploy.yml` (`kubectl top pods -n --no-headers` cada poll), `resource-usage.mjs` (`parseKubectlTop`, `parseCpuMillicores`, `parseMemoryMiB`, agregados)                  | `resource-usage.test.mjs` (parseo, agregados, CLI)                | `evidence-performance-resource-usage-<run_id>` |
| I/O, pools, FDs solo si Prometheus; si no "no disponible" | Sin Prometheus → `no disponible`     | 1.3      | `deploy.yml` (bloque condicional `secrets.PROM_URL`), `resource-usage.mjs` (`NOT_AVAILABLE`, `extra`)                                                                     | `resource-usage.test.mjs` (sin/con Prometheus, parcial)           | `resource-usage.json.extra`                    |
| Corrida real: artifact generado                           | Verificar artifact en staging        | 2.1      | —                                                                                                                                                                         | Pendiente (sin EKS/metrics-server/Prometheus en este entorno)     | —                                              |
| Validación OpenSpec                                       | `--strict`                           | 2.2      | `openspec/changes/ci-stage8-resource-usage-observation/`                                                                                                                  | `openspec validate ci-stage8-resource-usage-observation --strict` | Verde                                          |
| RTM actualizado                                           | Este archivo                         | 2.3      | `docs/traceability/ci-stage8-resource-usage-observation.md`                                                                                                               | Revisión                                                          | Este archivo                                   |

## Notas

- Observación advisory por diseño: no se añade al agregador ni tiene threshold.
  Promoción solo si el equipo acuerda un threshold.
- Verificación unitaria y estática (`vitest`, `actionlint`, `openspec
validate`); sin corrida real de staging en este entorno.
