# Spec Delta: ci-unit-test-async-leaks

## Purpose

Activar detección de async leaks en unit tests (detectAsyncLeaks + logHeapUsage) y agregar heap-based retention assertions para detectar memory leaks.

## ADDED Requirements

### Requirement: Async leak detection

Los configs de Vitest SHALL activar detectAsyncLeaks: true para detectar leaks de recursos async (timers, handles, etc.).

#### Scenario: Async leak detected

- **WHEN** un test deja un timer o handle async sin limpiar
- **THEN** Vitest SHALL reportar el leak con el test que lo causó
- **Test:** Unit

#### Scenario: No async leaks

- **WHEN** todos los tests limpian sus recursos async correctamente
- **THEN** Vitest SHALL no reportar leaks
- **Test:** Unit

### Requirement: Heap usage logging

Los configs de Vitest SHALL activar logHeapUsage: true para monitorear uso de memoria por test.

#### Scenario: Heap usage reported

- **WHEN** se ejecutan unit tests en CI
- **THEN** el uso de heap por test SHALL reportarse en el output
- **Test:** Unit

### Requirement: Heap-based retention assertions

Los tests que verifican retención de memoria SHALL usar @memlab/core heap assertions (tagObject + hasObjectWithTag).

#### Scenario: Retention assertion passes

- **WHEN** un objeto tagged no se retiene después de GC
- **THEN** hasObjectWithTag SHALL retornar false
- **Test:** Unit

#### Scenario: Retention assertion fails

- **WHEN** un objeto tagged se retiene después de GC (memory leak)
- **THEN** hasObjectWithTag SHALL retornar true y el test SHALL fallar
- **Test:** Unit
