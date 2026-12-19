# Load Testing k6 gate (Stage 8)

## Why

Perf smoke previo; constant-arrival-rate; thresholds p95+error+dropped_iterations; preAllocatedVUs/maxVUs; contador propio 429; abortOnFail+delayAbortEval; umbrales PRD/NFR o warn-only <=3 corridas; salida summary JSON + baseline.json (consumen 9/10/11). QUITADO Locust.

## What Changes

- Gate por release candidate. Produce baseline.json consumido por Stages 9, 10 y 11.

## Capabilities

- New: ci-stage8-load-test-gate

## Impact

- Affected workflows: .github/workflows/ (Stage 7/8/9/11 pipelines)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md
- Affected specs: openspec/specs/ (new capabilities)

## Consumidores

- Stages 9, 10 y 11 consumen los artifacts producidos por este change (cuando aplica).

## Deltas consolidados (caja)

- Gate por release candidate. Produce baseline.json consumido por Stages 9, 10 y 11.

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitacion.

## Dependencias

- ci-stage8-performance-preconditions

## Veredicto blocking/advisory

- Bloqueante (con ratchet warn-only <=3 corridas)
