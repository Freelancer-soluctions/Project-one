## Contexto

Pruebas de autorización (A01/BFLA) + regresión por vulnerabilidad corregida (SSDF PW.8.2) en Stage 4 (POST-BUILD),
complementarias a SAST/SCA (estático). Sin tocar las cajas SECURITY/QUALITY del Stage 4.

## Decisiones

### D1 — supertest + Testcontainers (backend real)

- Correr contra la API real (supertest) con BD real (Testcontainers), no mocks.

### D2 — Fixtures de authz (admin/user/manager)

- Usuarios de prueba deterministas con roles C01/C02/C03 y JWT.

### D3 — Vuln regression suite que crece

- Cada vuln corregida añade un test; vincular a issue (PW.8.2).

### D4 — BOLA dinámico → Stage 7

- BOLA/IDOR contra staging va a Stage 7 (DAST).

### D5 — Tenants N/A

- Proyecto single-tenant (guía A.10).

## Threat model (STRIDE)

- **Spoofing**: mitigado por JWT + validación de sesión.
- **Tampering**: mitigado por CSRF conditional (`csrfConditional` montado en `app.use('/api/v1', csrfConditional, routes)`). Supuesto: el middleware se ejecuta antes de auth para POST sin token CSRF → 403.
- **Repudiation**: mitigado por audit logging (si aplica).
- **Information disclosure**: mitigado por matriz de autorización (403 con sesión válida sin permiso).
- **Denial of service**: mitigado por rate limiting (Stage 1).
- **Elevation of privilege**: mitigado por RBAC (roles/permisos explícitos, default deny).

## Migración / Rollback

- Sin cambios de app. Rollback = revertir el commit.
