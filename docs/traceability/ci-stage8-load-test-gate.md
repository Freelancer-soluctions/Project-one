# RTM — ci-stage8-load-test-gate

Change: `openspec/changes/ci-stage8-load-test-gate/`
Contrato: `docs/ci-cd/stage8-load-test-gate.md`

| Requisito                                        | Escenario                                   | Task     | Código                                                                                                                                                       | Prueba                                                       | Evidencia                                  |
| ------------------------------------------------ | ------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------ |
| Perf smoke previo en cada deploy a staging       | Script válido + carga mínima antes del gate | 1.1      | `deploy.yml` (`performance-perf-smoke`: `node --check`, `k6 run e2e/performance/perf-smoke.js`), `e2e/performance/perf-smoke.js`                             | `load-gate.test.mjs` (jobs, smoke)                           | `evidence-performance-perf-smoke-<run_id>` |
| Smoke falla → gate saltado, deploy no promovido  | Skip no autorizado en agregador             | 1.1      | `deploy.yml` (`performance-load-test-gate.if: needs.performance-perf-smoke.result == 'success'`), `stage8-performance-complete.needs`                        | `load-gate.test.mjs` (gating, skip/failure fallan agregador) | `stage8-performance-complete` FAIL         |
| constant-arrival-rate, 5–60 min                  | Executor y acote de duración                | 1.2      | `e2e/performance/load-test.js` (`constant-arrival-rate`, clamp `[300, 3600]`)                                                                                | `load-gate.test.mjs` (script contract)                       | `summary.json`                             |
| Thresholds p95 + error rate + dropped_iterations | p95/error/dropped; dropped > 0 → INVÁLIDA   | 1.2      | `e2e/performance/load-test.js` (thresholds), `scripts/ci/load-gate-verdict.mjs` (`extractMetrics`, `evaluateLoadGate`)                                       | `load-gate.test.mjs` (thresholds, INVALID)                   | `load-verdict.json`                        |
| preAllocatedVUs/maxVUs                           | Dimensionado al runner                      | 1.2      | `load-test.js` (`LOAD_VUS`/`LOAD_MAX_VUS`), `deploy.yml` (`vars.LOAD_TEST_VUS`/`MAX_VUS`)                                                                    | `load-gate.test.mjs` (script contract + wiring)              | `summary.json`                             |
| Contador propio 429 + abortOnFail/delayAbortEval | 429 fuera de `http_req_failed`; corte error | 1.3, 1.4 | `e2e/performance/load-test.js` (`Counter('http_429')`, `expectedStatuses`, `abortOnFail: true`, `delayAbortEval: '30s'`)                                     | `load-gate.test.mjs` (429 counter, abort config, 429 fail)   | `http_429` en summary/veredicto            |
| Umbrales PRD/NFR o warn-only ≤3 corridas         | Ratchet warn-only                           | 1.2, 1.3 | `scripts/ci/load-gate-verdict.mjs` (`WARN_ONLY_RUNS = 3`, `warnOnly`), `deploy.yml` (`LOAD_GATE_PRIOR_RUNS`)                                                 | `load-gate.test.mjs` (warn-only <3, FAIL ≥3, sin umbrales)   | `load-verdict.json`                        |
| Salida summary JSON + baseline.json              | baseline.json como artifact                 | 1.5      | `load-test.js` (`handleSummary`), `load-gate-verdict.mjs` (`buildBaseline`), `deploy.yml` (upload `evidence-performance-load-gate-<run_id>`, `if: always()`) | `load-gate.test.mjs` (baseline, CLI, upload always)          | `baseline.json` en artifact (30 días)      |
| Agregador stage8-performance                     | needs preconditions + load; strict          | 2.1      | `deploy.yml` (`stage8-performance-complete.needs`), `stage-aggregator-verdict.mjs` (modo `stage8-performance`)                                               | `load-gate.test.mjs` (needs, skip no autorizado)             | `stage8-performance-complete`              |
| Corrida real contra staging                      | Verificar baseline.json                     | 3.1      | —                                                                                                                                                            | Pendiente (sin staging en este entorno)                      | —                                          |
| Validación OpenSpec                              | `--strict`                                  | 3.2      | `openspec/changes/ci-stage8-load-test-gate/`                                                                                                                 | `openspec validate ci-stage8-load-test-gate --strict`        | Verde                                      |
| RTM actualizado                                  | Este archivo                                | 3.3      | `docs/traceability/ci-stage8-load-test-gate.md`                                                                                                              | Revisión                                                     | Este archivo                               |

## Notas

- La corrida real de k6 contra staging no se ejecutó aquí; la verificación es
  unitaria y estática (`vitest`, `actionlint`, `openspec validate`).
- `e2e/performance/load-test.js` y `perf-smoke.js` usan módulos de k6
  (`k6/http`, `k6/metrics`); aquí solo se valida su sintaxis con `node --check`
  y su contrato en tests.
- La migración `grafana/k6-action@v0.3.1` → `setup-k6-action`/`run-k6-action`
  del change `ci-stage8-performance-verdict` se evita aquí: el gate usa k6 vía
  `mise exec` (herramienta pineada y no archivada).
