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

## Deltas consolidados (re-verificación Stage 8 SECURITY)

- Rate-limit bajo carga: verificación dentro de load/spike (sin job aparte). Contador propio: 429 esperados vs inesperados por identidad de prueba (usuario/token).
- Endpoints con identidad: límite por identidad (cabecera/cookie) → k6 con varias identidades.
- Endpoints sin identidad (login/OTP): límite por IP → tasa ofrecida < límite; generador usa 1 IP.
- Exención solo por cabecera secreta en scope-down de STAGING, registrada en manifiesto; NUNCA por IP (runners sin IP estable) ni en producción.
- WAF rate-based rules: mínimo 100 req/ventana; si el límite lo impone WAF, la ráfaga mínima supera 100 peticiones.
- Resultado: parte del summary de load/spike → Stage 9.

## Dependencias

- ci-stage8-performance-preconditions

## Veredicto blocking/advisory

- Bloqueante (con ratchet warn-only <=3 corridas)
