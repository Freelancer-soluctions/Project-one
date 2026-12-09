## Purpose

Pruebas de autorización (OWASP A01:2025 Broken Access Control · API5:2023 BFLA · CWE-862/863) + regresión por vulnerabilidad corregida (SSDF PW.8.2) en Stage 4 (POST-BUILD), con
evidencia vinculada a issues.

## ADDED Requirements

### Requirement: Pruebas de autorización en Stage 4

El pipeline SHALL ejecutar pruebas de autorización (broken access control, BFLA) contra la API real en Stage 4 (backend).

#### Scenario: Autenticación (401)

- **WHEN** se accede a un endpoint protegido sin token válido
- **THEN** se retorna 401 (no autenticado)

#### Scenario: Autorización (403)

- **WHEN** se accede a un endpoint protegido con sesión válida pero sin permiso
- **THEN** se retorna 403 (no autorizado)

#### Scenario: IDOR funcional (Stage 4)

- **WHEN** un usuario autenticado intenta acceder a un recurso de otro usuario (IDs de fixtures)
- **THEN** se retorna 403/404 (no acceso)

#### Scenario: Demarcación con Schemathasis

- **WHEN** se evalúa authz
- **THEN** Schemathasis cubre contrato/shape (401/403 como respuestas posibles)
- **AND** security-functional cubre lógica de permisos (403 con sesión válida sin permiso)

### Requirement: Frontera IDOR-funcional vs BOLA-dinámico

Stage 4 SHALL cubrir aserciones estáticas de autorización sobre recursos (IDs de fixtures). El BOLA/IDOR dinámico contra el
entorno desplegado SHALL ir a Stage 7 (DAST/API security testing).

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

El job SHALL adoptar la convención `evidence-<job>-<run_id>` (naming, retención ≤400 días en GH + export externo 7 años,
JUnit, `if: always()`), definida en `ci-test-evidence`.

#### Scenario: Evidencia

- **WHEN** el job finaliza (éxito o fallo)
- **THEN** se sube un artifact con naming `evidence-security-functional-<run_id>`
- **AND** se aplica la retención definida en ci-test-evidence
