# Tasks - ci-stage8-load-test-gate

## 1. Implementación

- [x] 1.1 Crear workflow/perf smoke job (script válido + carga mínima) en cada deploy a staging
- [x] 1.2 Implementar k6 load test con constant-arrival-rate, thresholds p95+error+dropped_iterations
- [x] 1.3 Añadir contador propio 429 (Counter + Threshold)
- [x] 1.4 Configurar abortOnFail + delayAbortEval
- [x] 1.5 Emitir summary JSON + baseline.json como artifact

## 2. Agregador

- [x] 2.1 Registrar en stage8-performance (needs: preconditions + load)

## 3. Verificación

- [ ] 3.1 Ejecutar load test contra staging; verificar baseline.json — pendiente (sin staging en este entorno)
- [x] 3.2 openspec validate ci-stage8-load-test-gate
- [x] 3.3 Actualizar docs/traceability/ci-stage8-load-test-gate.md
