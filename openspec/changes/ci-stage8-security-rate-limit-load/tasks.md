# Tasks - ci-stage8-security-rate-limit-load

## 1. Implementación

- [x] 1.1 Añadir contador de 429 esperados vs inesperados en load/spike jobs (`e2e/performance/load-test.js`, `e2e/performance/spike-test.js`, `scripts/ci/load-gate-verdict.mjs`, `scripts/ci/spike-verdict.mjs`; job condicional `performance-rate-limit-load`).
- [x] 1.2 Distinguir por identidad de prueba (usuario/token) (helper `e2e/performance/rate-limit-load.js`, tag `identity`; el resumen solo guarda ids, nunca tokens).
- [x] 1.3 Endpoints con identidad: k6 con varias identidades; sin identidad: 1 IP, tasa < límite (`resolveRateLimitPlan`, `RATE_LIMIT_ANON_PATH`, tope 0.8×límite).
- [x] 1.4 Exención solo por cabecera secreta en scope-down de staging (registrada en manifiesto) (`docs/ci-cd/stage8-waf-scope-down-manifest.json`, `scripts/ci/rate-limit-exemption.mjs`; IP y producción rechazados).

## 2. Agregador

- [x] 2.1 Registrar en stage8-performance/stage8-complete como job condicional (N/A si no hay rate-limit) (`CONDITIONAL_SKIP_FLAGS['stage8-performance']`, `rateLimitActive`).

## 3. Verificación

- [ ] 3.1 Ejecutar load/spike con rate-limit activo; verificar sin 429 inesperados — pendiente (sin staging/secretos/rate-limit real en este entorno; verificado con unit tests y fixtures).
- [x] 3.2 openspec validate ci-stage8-security-rate-limit-load (con `--strict`).
- [x] 3.3 Actualizar docs/traceability/ci-stage8-security-rate-limit-load.md
