# ci-security-functional Specification

## Purpose

Pruebas de autorización (OWASP A01:2025 Broken Access Control · API5:2023 BFLA · CWE-862/863) + regresión por vulnerabilidad corregida (SSDF PW.8.2) en Stage 4 (POST-BUILD), con
evidencia vinculada a issues.

## Requirements

### Requirement: Pruebas de autorización en Stage 4

El pipeline SHALL ejecutar pruebas de autorización (broken access control, BFLA) contra la API real en Stage 4 (backend).

#### Scenario: Autorización básica

- **WHEN** se accede a un endpoint protegido
- **THEN** se valida autenticación (401) y autorización (403)

### Requirement: Matriz de autorización rol × endpoint × código (permitido Y denegado)

El suite SHALL incluir una matriz explícita con al menos un endpoint por rol (C01/C02/C03), con casos positivos
(permitido → 200) y negativos (denegado → 403 con sesión válida), además de 401 sin credencial.

#### Scenario: Sin credencial (401)

- **WHEN** se accede a un endpoint protegido sin JWT
- **THEN** recibe 401 (no 403)

#### Scenario: Permitido

- **WHEN** un rol autorizado accede a su endpoint
- **THEN** recibe 200 (no 403)

#### Scenario: Denegado

- **WHEN** un rol no autorizado accede con sesión válida
- **THEN** recibe 403 (no 200)

### Requirement: Modo de activación blocking desde día 1

El gate SHALL ser blocking desde el día 1 (sin advisory ciego ni ratchet sin criterio de graduación).

#### Scenario: Blocking desde día 1

- **WHEN** el gate se activa
- **THEN** falla el job ante cualquier violación (blocking)

#### Scenario: Demarcación con Schemathasis

- **WHEN** se evalúa authz
- **THEN** Schemathasis cubre contrato/shape (401/403 como respuestas posibles)
- **AND** security-functional cubre lógica de permisos (403 con sesión válida sin permiso)

### Requirement: Frontera IDOR-funcional vs BOLA-dinámico

Stage 4 SHALL cubrir aserciones estáticas de autorización sobre recursos (IDs de fixtures). El BOLA funcional (2 cuentas
A/B, API1:2023) y el BOLA/IDOR dinámico contra el entorno desplegado SHALL ir a Stage 7 (DAST/API security testing).

#### Scenario: Frontera

- **WHEN** se prueba BOLA/IDOR contra staging
- **THEN** la prueba va al Stage 7 (DAST/API security testing)
- **AND** Stage 4 solo cubre aserciones estáticas sobre fixtures

### Requirement: Regresión por vulnerabilidad corregida (SSDF PW.8.2)

Cada vulnerabilidad corregida SHALL añadir un test de regresión al suite, vinculado al issue de tracking.

#### Scenario: Regresión

- **WHEN** se corrige una vulnerabilidad reportada
- **THEN** se añade un test de regresión al suite
- **AND** el test referencia el issue (PW.8.2: documentar y triar resultados)

### Requirement: BOLA dinámico → Stage 7

Las pruebas dinámicas de BOLA/IDOR contra el entorno desplegado SHALL ir a Stage 7, no al Stage 4.

#### Scenario: BOLA dinámico

- **WHEN** se prueba BOLA/IDOR contra staging
- **THEN** la prueba va al Stage 7 (DAST/API security testing)

### Requirement: Tenants out of scope

El proyecto SHALL considerarse single-tenant (guía A.10); las pruebas de aislamiento multi-tenant SHALL marcarse como
fuera de alcance y no se implementarán.

#### Scenario: Single-tenant

- **WHEN** se evalúa multi-tenant
- **THEN** se marca como fuera de alcance (proyecto single-tenant)

### Requirement: Evidencia vinculada a issues

La evidencia de las pruebas de seguridad funcional SHALL vincularse a los issues de tracking (PW.8.2).

#### Scenario: Evidencia

- **WHEN** un test de seguridad funcional falla
- **THEN** el resultado se tria y documenta en el issue tracker

### Requirement: Convención de evidencia

El job SHALL adoptar la convención `evidence-<job>-<run_id>` (naming, retención 30 días en GH por defecto, hasta ≤400 días;
export externo 7 años es responsabilidad de infra/Stage 9, JUnit, `if: always()`), definida en `ci-test-evidence`.

#### Scenario: Evidencia

- **WHEN** el job finaliza (éxito o fallo)
- **THEN** se sube un artifact con naming `evidence-security-functional-<run_id>`
- **AND** se aplica la retención definida en ci-test-evidence
