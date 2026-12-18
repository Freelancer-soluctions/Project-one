# Rate-limit bajo carga legítima (Stage 8 SECURITY)

## Why

Verifica que la carga legítima NO dispare 429/503 inesperados dentro de load y spike (sin job aparte). Dueño de "el rate-limit funciona" es Stage 7 SECURITY (ráfaga mínima); aquí NO se repite. Contador propio: 429 esperados vs inesperados, por identidad de prueba (usuario/token). Endpoints con identidad (API): límite por identidad (cabecera/cookie) → k6 con varias identidades. Endpoints sin identidad (login/OTP): límite por IP → tasa ofrecida < límite; el generador usa 1 IP. Exención solo por cabecera secreta en un scope-down de STAGING, registrada en el manifiesto; NUNCA por IP (los runners no tienen IP estable) y NUNCA en producción. Resultado: parte del summary de load/spike → Stage 9.

## What Changes

- MODIFIES: dentro de load/spike jobs, añadir contador de 429 esperados vs inesperados por identidad de prueba.

## Capabilities

- New: ci-stage8-security-rate-limit-load

## Impact

- Affected workflows: .github/workflows/ (Stage 8 performance jobs)
- Affected scripts: scripts/ci/stage-aggregator-verdict.mjs (conditional job)

## Consumidores

- Stage 9 (security gate consume el summary con 429 expected/unexpected).

## Deltas consolidados (caja)

- Stage 8 SECURITY re-verificación: rate-limit bajo carga legítima (condicional).

## Non-goals

- No repetir la ráfaga mínima (dueño Stage 7).
- No configurar protección WAF (postura en Stage 7 Prowler + IaC en Stage 6/9).

## Riesgos

- Precondiciones externas (rate-limit activo en staging) pueden bloquear la habilitación.

## Dependencias

- ci-stage8-performance-preconditions (aggregator modes)
- ci-stage8-load-test-gate (MODIFIES its load job to add the 429 expected/unexpected counter)
- ci-stage8-spike-test-gate (MODIFIES its spike job to add the 429 expected/unexpected counter)
- ci-stage7-rate-limit-burst-shape (dueño del rate-limit)

## Veredicto blocking/advisory

- Bloqueante, CONDICIONAL: skip autorizado solo si staging no tiene rate-limit activo (debe declararse en el aggregator stage8-\* conditional-skip list).
