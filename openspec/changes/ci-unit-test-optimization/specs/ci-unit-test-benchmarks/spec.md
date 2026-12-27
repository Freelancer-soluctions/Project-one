# Spec Delta: ci-unit-test-benchmarks

## Purpose

Implementar benchmark regression gate con baselines commiteadas, usando el bench rewrite de Vitest 5 (bench fixture, writeResult, bench.compare).

## ADDED Requirements

### Requirement: Benchmark test files

El repositorio SHALL contener archivos `.bench.*` para componentes críticos de performance.

#### Scenario: Benchmark file exists

- **WHEN** se busca benchmarks en el repositorio
- **THEN** SHALL existir al menos un archivo `.bench.ts` o `.bench.js` en apps/client o apps/server
- **Test:** Unit

### Requirement: Benchmark baseline committed

Los resultados de benchmark SHALL commitearse como baseline (writeResult) para comparación.

#### Scenario: Baseline committed

- **WHEN** se ejecuta el benchmark en CI
- **THEN** el resultado SHALL compararse contra el baseline commiteado
- **Test:** Integration

### Requirement: Benchmark regression gate

El pipeline CI SHALL incluir un job de benchmark que falle si hay regresión significativa.

#### Scenario: No regression

- **WHEN** el benchmark no muestra regresión vs. baseline
- **THEN** el job SHALL pasar
- **Test:** Integration

#### Scenario: Regression detected

- **WHEN** el benchmark muestra regresión > threshold configurado
- **THEN** el job SHALL fallar con mensaje indicando la regresión
- **Test:** Integration

#### Scenario: Blocking mode after calibration

- **WHEN** el benchmark gate se ejecuta en modo blocking (tras calibración)
- **THEN** una regresión SHALL bloquear el pipeline
- **Test:** Integration

### Requirement: Nightly non-blocking first

El benchmark gate SHALL ser non-blocking (advisory) inicialmente, luego blocking tras calibración.

#### Scenario: Advisory mode

- **WHEN** el benchmark gate se ejecuta por primera vez
- **THEN** SHALL ser non-blocking (continue-on-error: true) hasta calibración
- **Test:** Integration
