## Purpose

Cobertura de tests para componentes (unit/integration) y su colocación real en CI (Stage 2, `test-unit-client`),
su desviación respecto a §23.3 y el estado de sharding y safety gates.

## ADDED Requirements

### Requirement: Component tests en Stage 2

Los component tests de cliente (Vitest + Testing Library) SHALL ejecutarse en Stage 2 dentro del job
`test-unit-client`, de forma blocking y path-scoped por `repo-discovery`, sin depender del artefacto de
build.

#### Scenario: Ejecución en pre-build

- **WHEN** un PR cambia `client` o `shared`
- **THEN** `test-unit-client` ejecuta la suite de cliente (incluidos los component tests)
- **AND** un fallo propaga a `prebuild-tests-complete`

#### Scenario: Sin artefacto

- **WHEN** corre `test-unit-client`
- **THEN** no descarga `client-dist` ni la imagen del backend
- **AND** solo usa checkout y `setup-monorepo`

### Requirement: Desviación documentada respecto a §23.3

La desviación entre §23.3 (que lista los component tests en Stage 4) y la implementación real (Stage 2)
SHALL estar documentada con su justificación, sin implicar una migración en este change.

#### Scenario: Documentación de la desviación

- **WHEN** se consulta la documentación de component tests
- **THEN** se encuentra la tabla §23.3 vs. real y el motivo (tests source-level, feedback temprano)
- **AND** se declara que la migración a Stage 4 es una decisión futura

### Requirement: Sharding dormido con safety gates

El sharding de `test-unit-client` SHALL permanecer inactivo mientras la suite esté por debajo del umbral;
el merge gate y los safety gates SHALL estar presentes y ser verificables.

#### Scenario: Suite rápida

- **WHEN** la suite de cliente tarda menos de 5 min (medido: 145-166 s)
- **THEN** no se activa ninguna matriz de sharding
- **AND** el artifact sigue siendo `coverage-client-shard-1`

#### Scenario: Safety gates

- **WHEN** se revisa la configuración de tests
- **THEN** Vitest tiene `allowOnly` desactivado en CI (gate transversal; Playwright `forbidOnly` es e2e, no component tests)
- **AND** el coverage merge gate valida artifacts y propaga fallos de shard
