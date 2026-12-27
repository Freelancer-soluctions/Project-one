# RTM — ci-stage11-cache-hygiene

Change: `openspec/changes/ci-stage11-cache-hygiene/`
Doc: `docs/ci-cd/ci-cd-pipeline-empresarial.md` §23.3

| Requisito                                   | Escenario                                  | Task | Código                                                                     | Prueba                                                | Evidencia          |
| ------------------------------------------- | ------------------------------------------ | ---- | -------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------ |
| Cache purge por evento (PR closed), no cron | PR cerrado → purge corre                   | 1.1  | `.github/workflows/cache-hygiene.yml` (`on: pull_request types: [closed]`) | `actionlint`                                          | Verde              |
| Dry-run primero                             | PURGE_ENABLED=false → lista sin borrar     | 1.1  | `cache-hygiene.yml` (dry-run default)                                      | Revisión manual                                       | Verde              |
| Exclusión de cachés activas                 | Cachés < 7 días no se borran               | 1.1  | `cache-hygiene.yml` (MAX_AGE_DAYS=7, cutoff filter)                        | Revisión manual                                       | Verde              |
| Evicción nativa (7 días / 10 GB)            | Cachés expiran sin intervención manual     | 1.2  | GitHub Actions native eviction (no custom code)                            | Revisión manual                                       | Verde              |
| Validación OpenSpec                         | `--strict`                                 | 2.1  | `openspec/changes/ci-stage11-cache-hygiene/`                               | `openspec validate ci-stage11-cache-hygiene --strict` | Verde              |
| RTM                                         | Trazabilidad requisito -> código -> prueba | 2.2  | `docs/traceability/ci-stage11-cache-hygiene.md`                            | Este documento                                        | —                  |
| Validar purge en staging                    | Purge funciona sin errores                 | 2.3  | `.github/workflows/cache-hygiene.yml`                                      | Ejecución manual en staging                           | Pendiente (deploy) |

## Notas

- Change ADVISORY (best-effort hygiene); excluido de agregadores stage11-monitoring/stage11-complete.
- Dry-run por defecto; purga real solo con `PURGE_ENABLED=true`.
- Evicción nativa de GitHub Actions (7 días sin uso / 10 GB) cubre el resto.
