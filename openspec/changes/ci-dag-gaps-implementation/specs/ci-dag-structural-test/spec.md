# Spec Delta: ci-dag-structural-test

## Purpose

Implementar un test automatizado que verifica invariantes estructurales del DAG del pipeline CI para prevenir drift a medida que ci.yml crece.

## ADDED Requirements

### Requirement: DAG structural test file

El repositorio SHALL contener un archivo `tests/ci/dag-structural.test.mjs` que parsea `ci.yml` y verifica invariantes.

#### Scenario: Test file exists and runs

- **WHEN** se ejecuta `npm run test:scripts`
- **THEN** el test dag-structural SHALL ejecutarse y reportar resultados
- **Test:** Unit

### Requirement: Timeout invariant

Todo job en ci.yml SHALL tener `timeout-minutes` definido.

#### Scenario: Missing timeout

- **WHEN** un job en ci.yml no tiene `timeout-minutes`
- **THEN** el test SHALL fallar con mensaje indicando el job sin timeout
- **Test:** Unit

### Requirement: needs-if coherence invariant

Todo job que lea `needs.repo-discovery.outputs.*` en su condición `if:` SHALL declarar `needs: repo-discovery`.

#### Scenario: Missing needs declaration

- **WHEN** un job usa `needs.repo-discovery.outputs.X` en su `if:` pero no declara `needs: repo-discovery`
- **THEN** el test SHALL fallar con mensaje indicando el job y el output faltante
- **Test:** Unit

#### Scenario: All jobs have timeout

- **WHEN** todos los jobs en ci.yml tienen `timeout-minutes` definido
- **THEN** el test SHALL pasar sin errores
- **Test:** Unit

### Requirement: Aggregator coverage invariant

Cada aggregator SHALL cubrir la unión de todos los jobs que están en su tier (gated lanes).

#### Scenario: Incomplete aggregator

- **WHEN** un aggregator no incluye todos los jobs de su tier en `needs`
- **THEN** el test SHALL fallar con mensaje indicando el job faltante
- **Test:** Unit

### Requirement: Acyclicity invariant

El grafo de dependencias del pipeline SHALL ser acíclico (DAG válido).

#### Scenario: Circular dependency

- **WHEN** se detecta un ciclo en las dependencias `needs` del pipeline
- **THEN** el test SHALL fallar con mensaje indicando el ciclo detectado
- **Test:** Unit

#### Scenario: Complete aggregator

- **WHEN** un aggregator incluye todos los jobs de su tier en `needs`
- **THEN** el test SHALL pasar sin errores para ese aggregator
- **Test:** Unit

### Requirement: Layer budget invariant

El critical path del pipeline (cadena de jobs más larga) SHALL no exceder un número configurable de capas.

#### Scenario: Critical path exceeds budget

- **WHEN** el critical path excede el número de capas configurado
- **THEN** el test SHALL fallar con mensaje indicando el critical path y el budget excedido
- **Test:** Unit

#### Scenario: Critical path within budget

- **WHEN** el critical path está dentro del número de capas configurado
- **THEN** el test SHALL pasar sin errores
- **Test:** Unit
