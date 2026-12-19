# RTM — ci-stage8-autoscaling-validation

Change: `openspec/changes/ci-stage8-autoscaling-validation/`
Contrato: `docs/ci-cd/stage8-autoscaling-validation.md`

| Requisito                                     | Escenario                               | Task | Código                                                                                                                                                                   | Prueba                                                                              | Evidencia                                |
| --------------------------------------------- | --------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- | ---------------------------------------- |
| Job de auto-scaling condicional HPA           | Solo si prod tiene HPA; sin HPA → N/A   | 1.1  | `deploy.yml` (`performance-autoscaling-validation`, `if: PROD_HPA_ENABLED == 'true'`), `stage-aggregator-verdict.mjs` (modo `stage8-performance`)                        | `autoscaling-validation.test.mjs` (job, skip condicional, failure)                  | Job + `stage8-performance-complete`      |
| HPA staging idéntico a prod con behavior      | Paridad y behavior explícito            | 1.2  | `scripts/ci/autoscaling-validation.mjs` (`normalizeHpaList`, `evaluateHpaParity`)                                                                                        | `autoscaling-validation.test.mjs` (paridad, behavior ausente, mismatch, ausente)    | `autoscaling-validation.json`            |
| Medir escalar→Ready→p95; scale-in             | Orden y ventana                         | 1.3  | `scripts/ci/autoscaling-validation.mjs` (`evaluateAutoscaling`), `scripts/ci/autoscaling-observe.mjs`, `e2e/performance/autoscaling-load.js`                             | `autoscaling-validation.test.mjs` (scale-out, p95, scale-in, target, CLI, colector) | Observaciones + reporte                  |
| Nivel nodo NO validado                        | Staging no escala nodos como prod       | 1.4  | `autoscaling-validation.mjs` (`nodeLevelNote`), `deploy.yml` (job summary)                                                                                               | `autoscaling-validation.test.mjs` (`nivel nodo NO validado`, validado)              | `nodeLevelNote` en reporte y job summary |
| Agregador stage8-performance conditional skip | N/A sin HPA; skip no autorizado con HPA | 2.1  | `stage-aggregator-verdict.mjs` (`CONDITIONAL_SKIP_FLAGS`, modos `stage8-performance`/`stage8-complete`), `deploy.yml` (`stage8-performance-complete`, `stage8-complete`) | `autoscaling-validation.test.mjs` (skip autorizado/no autorizado, strict completo)  | Agregador estricto                       |
| Corrida con HPA habilitado                    | Verificar métricas en staging           | 3.1  | —                                                                                                                                                                        | Pendiente (sin staging/EKS/Prometheus en este entorno)                              | —                                        |
| Validación OpenSpec                           | `openspec validate --strict`            | 3.2  | `openspec/changes/ci-stage8-autoscaling-validation/`                                                                                                                     | `openspec validate ci-stage8-autoscaling-validation --strict`                       | Verde                                    |
| RTM actualizado                               | Este archivo                            | 3.3  | `docs/traceability/ci-stage8-autoscaling-validation.md`                                                                                                                  | Revisión                                                                            | Este archivo                             |

## Notas

- La corrida real (k6 + kubectl + Prometheus contra staging) no se ejecutó aquí;
  la verificación es unitaria y estática (`vitest`, `actionlint`, `openspec`).
- `stage8-performance-complete` es el host mínimo de los modos Stage 8 del
  agregador (la fundación `ci-stage8-performance-preconditions` aún no existe);
  otros changes Stage 8 añaden sus jobs a `stage8-performance-complete.needs`.
