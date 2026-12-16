# Spec Delta

## MODIFIED Requirements

### Requirement: BOLA dinámico → Stage 7

Las pruebas dinámicas de BOLA/IDOR contra el entorno desplegado SHALL ir a Stage 7, no al Stage 4.
Este change materializa el requirement con la implementación de tests A/B de autorización y rate-limit burst
en el job `security-api-authz-ab` (change `ci-stage7-api-security-testing`).

#### Scenario: BOLA dinámico

- **WHEN** se prueba BOLA/IDOR contra staging
- **THEN** la prueba va al Stage 7 (DAST/API security testing)

#### Scenario: Materializado por ci-stage7-api-security-testing

- **WHEN** el change `ci-stage7-api-security-testing` se implementa
- **THEN** los tests A/B de autorización y rate-limit burst se ejecutan en Stage 7
