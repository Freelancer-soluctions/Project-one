# Proposal

## Why

Stage 7 necesita API Security Testing para BOLA/BFLA dinámico y rate-limit burst. El estándar OWASP API
Security Top 10 2023 (API1 BOLA, API4 Unrestricted Resource Consumption, API5 BFLA) exige pruebas de
autorización entre usuarios y validación de rate limits. El spec `ci-security-functional` ya declara que
"BOLA dinámico → Stage 7" — este change materializa ese requirement.

El box SECURITY revisado define: tests A/B propios contra staging, matriz de autorización de Stage 4, rate-limit
con k6 Counter+Threshold, precondición de paridad de config staging=producción.

## What Changes

- Implementar job `security-api-authz-ab` que ejecuta tests de autorización A/B contra staging (BOLA/BFLA
  dinámico) con las mismas cuentas y matriz de Stage 4.
- Implementar job `security-api-rate-limit-burst` que ejecuta prueba de ráfaga con k6 en endpoints sensibles
  (login, OTP, restablecer contraseña) verificando respuestas 429.
- Precondición: diff de configuración de rate-limit entre staging y producción; si difiere, la prueba FALLA.
- Motor: k6 con métrica propia (Counter) que cuenta respuestas 429 y threshold (count>=1). NO usar http_req_failed.
- Cuenta/IP aislada y ejecución al FINAL del stage.
- Resultado como artifact → Stage 9 (security gate) lo consume.
- QUITADO: 42Crunch (plan gratuito solo no comercial), "ZAP API scan" (no documenta BOLA entre usuarios).

## Capabilities

### New Capabilities

- `ci-stage7-api-security-testing`: API Security Testing (BOLA/BFLA dinámico + rate-limit burst) en Stage 7.

### Modified Capabilities

- `ci-security-functional`: Materializa el requirement "BOLA dinámico → Stage 7" con la implementación de los
  tests A/B y rate-limit burst.

## Impact

- Affected tests: `e2e/` (tests de autorización A/B, k6 scripts).
- Affected workflows: `.github/workflows/deploy.yml` (Stage 7), jobs `security-api-authz-ab` y
  `security-api-rate-limit-burst`.
- New spec: `openspec/specs/ci-stage7-api-security-testing/spec.md`.
- Modified spec: `openspec/specs/ci-security-functional/spec.md`.
- Agregador: `stage7-security-complete` (strict, needs both jobs).

## Non-goals

- No implementa DAST Active Scan (change separado `ci-stage7-dast-active-scan`).
- No implementa cloud posture scan (change separado `ci-stage7-cloud-posture-prowler`).
- No implementa synthetic monitoring (change separado `ci-stage7-synthetic-monitoring`).
- No implementa 42Crunch (plan gratuito no comercial).

## Riesgos

- Tests A/B pueden ser flaky si las cuentas no están configuradas. Mitigación: fail-closed (si no hay cuentas, falla).
- Rate-limit burst puede afectar staging. Mitigación: cuenta/IP aislada, ejecución al final del stage.
- Config de rate-limit puede diferir entre staging y producción. Mitigación: precondición fail-closed.

## Dependencias

- `ci-stage7-dast-active-scan`: El BOLA dinámico corre en el mismo stage SECURITY; DAST debe pasar primero
  (orden: DAST → BOLA → rate-limit).
- `adjust-global-rate-limit`: Aporta los knobs de rate-limit (auth-specific limiters: loginLimiter,
  forgotPasswordLimiter, changePasswordLimiter, refreshTokenLimiter) que se verifican. La precondición de paridad
  compara los knobs/env de los limiters auth-specific + la config desplegada staging vs producción,
  NO RATE_LIMIT_GLOBAL_MAX (que va después de verifyToken y no aplica a requests sin JWT).

## Deltas consolidados (caja)

- Rate-limit burst: forma 'límite + margen' en pocos segundos, una sola fuente (ver change ci-stage7-rate-limit-burst-shape).
- Precondición AWS: EKS no permitido sin aprobación; confirmación escrita o Simulated Events ≥2 semanas (ver ci-stage7-aws-approval-guard).
- Orden del stage: TESTING → DAST SECURITY → QUALITY → GOVERNANCE (ver doc 66.2).
