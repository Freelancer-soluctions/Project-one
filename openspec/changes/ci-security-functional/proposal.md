## Why

La guía §20.2 (mapa de controles) sitúa "Contract tests de seguridad (authz), pruebas de inyección" en la capa de
Integración (Stage 4 en §23.3), y SSDF PW.8.2 (NIST SP 800-218) exige "tests for previously reported vulnerabilities"
incorporados al suite. Hoy no existe un suite de seguridad funcional (autorización, BFLA) ni regresión por vulnerabilidad
corregida; SAST/SCA cubren código estático, no el comportamiento de autorización en runtime.

## What Changes

- **Suite de seguridad funcional (backend)**: pruebas de autorización (A01 broken access control, BFLA) contra la API
  real (supertest/Testcontainers), verificando que un usuario no accede a recursos de otro ni a endpoints fuera de su rol.
- **Regresión por vulnerabilidad corregida (SSDF PW.8.2)**: cada vulnerabilidad corregida añade un test de regresión al
  suite, vinculado al issue de tracking (PW.8.2 exige documentar y triar resultados en el issue tracker).
- **BOLA dinámico → Stage 7**: las pruebas dinámicas de BOLA/IDOR contra el entorno desplegado van a Stage 7 (§6.3.17).
- **Tenants: N/A**: proyecto single-tenant (guía A.10), no se prueban aislamientos multi-tenant.
- **BREAKING**: No aplica.

## Capabilities

### New Capabilities

- `ci-security-functional`: Pruebas de autorización (A01/BFLA) + regresión por vulnerabilidad corregida (SSDF PW.8.2) en
  Stage 4, con evidencia vinculada a issues.

### Modified Capabilities

- Ninguna.

## Systemic wiring (Stage 4 conventions)

> Convención centralizada: [`docs/ci-cd/stage4-wiring-conventions.md`](../../../docs/ci-cd/stage4-wiring-conventions.md) (change `ci-stage4-wiring-conventions`).

- **Agregador**: el job SHALL entrar en `needs` de `postbuild-security-complete` y autorizar su path-scope en
  `scripts/ci/stage-aggregator-verdict.mjs` (modo `postbuild-security`), con tests `npm run test:scripts`.
- **Path-scoping**: `repo-discovery.outputs.server|shared`.
- **BD de test**: declarar dependencia explícita a `ci-testcontainers` (o reutilizar el servicio PG de `test-integration`);
  añadir task de migración/seed de fixtures.
- **Evidencia**: SHALL adoptar la convención `evidence-<job>-<run_id>` de `ci-test-evidence`.
- **Flaky**: los security gates NO se cuarentenan (§23.3, protected paths).
- **Demarcación**: Schemathasis = contrato/shape (401/403); security-functional = lógica de permisos (403 con sesión válida).

## Impact

- **`apps/server`**: nuevo suite de tests de autorización (supertest/Testcontainers).
- **CI**: job en Stage 4 (POST-BUILD, backend) que corre el suite de seguridad funcional.
- **Consumo de artefacto**: NO consume `transfer-package` ni `client-dist` — corre source-level (supertest in-process
  sobre `src/`, precedente `test-integration` en ci.yml:3543). Declarado explícitamente para evitar ambigüedad.
- **No afecta**: producción, staging, ni flujos de la aplicación.

## Non-goals

- No añade DAST/BOLA dinámico (va en Stage 7).
- No añade SAST/SCA (ya en Stage 4 SECURITY, caja no tocada).
- No toca SAST/SCA ni otros controles de la caja SECURITY (solo seguridad funcional, un solo dueño de la caja).

## Riesgos

- **Fixtures de authz**: requieren usuarios/roles de prueba deterministas (admin, user, manager).
- **Crecimiento del suite**: cada vuln corregida añade un test; mantener el suite < 2 min o mover a Stage 4 amplio.

## Dependencias

- Depende de la BD de test (Testcontainers/PostgreSQL).
- Depende de fixtures de autenticación (JWT, roles C01/C02/C03).
