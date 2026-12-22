# Design - ci-stage7-rate-limit-burst-shape

## Decisiones

- **Forma de la ráfaga**: `constant-arrival-rate` con rate = RATE_LIMIT + MARGIN, timeUnit 1s, duración ≤10 s (default 5s). Decisión: modelo abierto (arrival-rate) porque el objetivo es superar el límite configurado, no simular VUs concurrentes.
- **Fuente única del límite**: env var RATE_LIMIT (alimentada por adjust-global-rate-limit vía rate-limit-parity.mjs). No hardcodear BURST_REQUESTS.
- **Margen**: RATE_LIMIT_MARGIN default 2; configurable para calibrar.
- **Detección**: Counter `rate_limit_429` + Threshold `count>=1`; NO usar http_req_failed (k6 no garantiza que 429 cuente).
- **Executor VUs**: preAllocatedVUs = ceil(rate/2), maxVUs = rate, dimensionados al runner.

## Alternativas consideradas

- `shared-iterations` (actual): descartado porque no controla la tasa por segundo y no modela ráfaga real.
- `ramping-arrival-rate`: descartado para este caso (ráfaga corta y constante es suficiente; ramping añade complejidad sin valor).

## ADR/RFC

- ADR: rate-limit burst como "límite + margen" (caja Stage 7 item 2, §67.1). AWS prohíbe request flooding; la ráfaga debe ser proporcional al límite, no flooding.

## Agregador

- Modifica `e2e/security/rate-limit-burst.js` (dueño: ci-stage7-api-security-testing). No crea test paralelo.
- Registrado en `stage7-security` aggregator (ya existe).

## Veredicto

- **Bloqueante** (política AWS + validez del gate).
