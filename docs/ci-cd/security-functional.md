# Security funcional — autorización (A01/BFLA) y regresión PW.8.2

Change: `ci-security-functional` (Stage 4 POST-BUILD, capa de Integración §23.3).

## Qué cubre

Pruebas **de comportamiento** de autorización contra la API real con PostgreSQL real
(`supertest` + `app` in-process, BD migrada y sembrada por `tests/setupGlobal.ts`). No son mocks y no
consumen `transfer-package` ni `client-dist`: corren source-level, igual que `test-integration`.

- **OWASP A01:2025 Broken Access Control / API5:2023 BFLA / CWE-862/863**.
- Separación explícita **401 vs 403**:
  - `401` sin credencial (no autenticado);
  - `403` con sesión JWT válida pero sin rol permitido o sin el permiso requerido.
- Matriz **rol × endpoint × código** con casos permitidos (200) y denegados (403).

## Matriz (endpoints reales)

Fixtures propios de la suite (`security-functional-user@test.local` C02,
`security-functional-manager@test.local` C03); no se reutilizan `admin@gmail.com` ni
`user2@gmail.com`, compartidos con otras suites de integración. Los fixtures se crean y se borran en el
mismo run.

| Rol (código) | Endpoint         | Permiso requerido | Resultado esperado                              |
| ------------ | ---------------- | ----------------- | ----------------------------------------------- |
| — (sin JWT)  | `/api/v1/users`  | —                 | 401                                             |
| — (sin JWT)  | `/api/v1/events` | —                 | 401                                             |
| C01 admin    | `/api/v1/users`  | — (bypass admin)  | 200                                             |
| C01 admin    | `/api/v1/events` | — (bypass admin)  | 200                                             |
| C02 user     | `/api/v1/events` | `canViewEvents`   | 403 sin permiso → 200 con permiso               |
| C02 user     | `/api/v1/users`  | `canViewUser`     | 403 (rol no permitido, aunque tenga el permiso) |
| C03 manager  | `/api/v1/users`  | `canViewUser`     | 403 sin permiso → 200 con permiso               |
| C03 manager  | `/api/v1/events` | `canViewEvents`   | 403 sin permiso → 200 con permiso               |

El admin pasa sin validar permisos (`verifyRole.ts`), por eso su caso positivo no requiere grants.

## Regresión por vulnerabilidad corregida (SSDF PW.8.2)

Convención en `apps/server/tests/integration/security-functional/vuln-regressions.integration.test.ts`:

1. Cada vulnerabilidad corregida **añade un test** al suite; nunca se borra al cerrar el issue.
2. El nombre/comentario del test referencia el **ID de tracking** (issue del tracker o change que la
   corrigió), porque PW.8.2 exige documentar y triar resultados en el issue tracker.
3. Si el test falla, se tria y documenta en el issue tracker; la evidencia JUnit del job queda como
   adjunto del run.

Regresiones incluidas hoy:

- `server-fix-role-permits-authorization`: un no-ADMIN con permiso asignado recibía 403 (el middleware
  leía `rolePermits` en vez de `permits`); el test exige 200.
- `server-restore-helmet-middleware` (follow-up B2): CSRF sigue exigiendo cookie + header en métodos
  no-GET; un POST sin tokens debe seguir en 403.

## Fronteras

- **Schemathesis** (`ci-schemathesis-blackbox`) = contrato/shape: 401/403 como respuestas posibles del
  OpenAPI. **Security functional** = lógica de permisos: 403 con sesión válida y sin permiso, 200 con
  el rol/permiso correcto.
- **BOLA/IDOR dinámico → Stage 7**: Stage 4 solo hace aserciones estáticas sobre IDs de fixtures. Las
  pruebas contra el entorno desplegado (DAST/API security testing) van a Stage 7.
- **Multi-tenant: N/A**: proyecto single-tenant (guía A.10); no se implementan pruebas de aislamiento
  entre tenants.

## Modo de activación

**Blocking desde el día 1**, sin advisory ni ratchet: cualquier 401/403/200 inesperado falla el job.
Los gates de seguridad no se cuarentenan (§23.3, protected paths); un rojo se corrige o se revierte,
no se silencia.

## CI

Job `security-functional` en `.github/workflows/ci.yml`:

- path-scope `repo-discovery.outputs.server|shared`;
- PostgreSQL 16 como service container (misma decisión que `test-integration`; no se añade
  Testcontainers ni se duplica el servicio);
- `prisma migrate deploy` + seed idempotente del `globalSetup` de Vitest;
- `npm run test:security-functional --workspace=apps/server`;
- agregado a `needs` de `postbuild-security-complete` y autorizado como scope `server` en
  `scripts/ci/stage-aggregator-verdict.mjs` (con tests en `npm run test:scripts`).

Presupuesto verificado: **10 tests en ~6 s** (límite del change: < 2 min).

## Evidencia

Convención `ci-test-evidence`: artifact `evidence-security-functional-<run_id>` con
`apps/server/reports/junit-security-functional.xml`, subido con `if: always()` y retención de 30 días
(≤ 400 días; export externo 7 años según la convención general). El JUnit permite triar fallos y
vincularlos al issue de tracking.
