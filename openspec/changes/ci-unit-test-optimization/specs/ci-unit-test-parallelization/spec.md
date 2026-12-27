# Spec Delta: ci-unit-test-parallelization

## Purpose

Desbloquear la paralelización de unit tests en CI cambiando de maxWorkers: 1 a pool: threads con workers múltiples, gated por vitest doctor y métricas de duración.

## ADDED Requirements

### Requirement: CI parallelization configuration

Los configs de Vitest para CI SHALL usar pool: 'threads' con workers múltiples en lugar de maxWorkers: 1.

#### Scenario: Threads pool in CI

- **WHEN** se ejecutan unit tests en CI (test:coverage:ci)
- **THEN** Vitest SHALL usar pool: 'threads' con al menos 2 workers
- **Test:** Integration

#### Scenario: Isolation preserved

- **WHEN** se paraleliza la ejecución de tests
- **THEN** isolate: true SHALL mantenerse para evitar race conditions por estado compartido
- **Test:** Integration

#### Scenario: Race condition detected

- **WHEN** se detecta una race condition con pool: threads
- **THEN** el pipeline SHALL revertir a maxWorkers: 1 y reportar el test afectado
- **Test:** Integration

### Requirement: Vitest 5 upgrade

El proyecto SHALL actualizar a Vitest v5.1.2+ como prerequisito para la paralelización mejorada.

#### Scenario: Upgrade successful

- **WHEN** se actualiza Vitest a v5.1.2+
- **THEN** todos los tests existentes SHALL pasar sin regresiones
- **Test:** Integration

#### Scenario: Node and Vite compatibility

- **WHEN** se actualiza a Vitest 5
- **THEN** Node SHALL ser ≥22.12 y Vite ≥6.4
- **Test:** Unit

### Requirement: Parallelization validation

La paralelización SHALL validarse con vitest doctor y métricas de duración antes de activarse.

#### Scenario: Vitest doctor check

- **WHEN** se configura la paralelización
- **THEN** vitest doctor SHALL reportar 0 issues de configuración
- **Test:** Unit

#### Scenario: Duration improvement

- **WHEN** la paralelización se activa
- **THEN** la duración total de la suite SHALL reducirse vs. la baseline serializada (umbral: >=30% reducción o sin regresión + doctor clean)
- **Test:** Integration

#### Scenario: Parallelization not activated

- **WHEN** vitest doctor reporta issues de configuración O la duración no mejora vs. baseline
- **THEN** la paralelización SHALL NO activarse y el pipeline SHALL usar maxWorkers: 1
- **Test:** Integration
