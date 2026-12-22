# Design - ci-stage8-load-test-gate

## Decisiones

- **Perf smoke previo** en cada deploy a staging (script válido + carga mínima).
- **Executor**: constant-arrival-rate (modelo abierto), 5-60 min.
- **Thresholds**: p95 + error rate + dropped_iterations (si no se sostuvo la tasa → INVÁLIDA).
- **VUs**: preAllocatedVUs/maxVUs dimensionados al runner.
- **429**: Counter propio (no http_req_failed); abortOnFail + delayAbortEval.
- **Umbrales**: PRD/NFR o warn-only hasta 3 corridas (ratchet time-boxed).
- **Salida**: summary JSON + baseline.json (consumen 9/10/11).

## Alternativas consideradas

- Locust: quitado (una sola herramienta de carga: k6).

## ADR/RFC

- ADR: Load testing gate por release candidate (caja Stage 8).

## Agregador

- Registrado en `stage8-performance` (needs: preconditions + load).

## Veredicto

- **Bloqueante** (con ratchet warn-only ≤3 corridas).
