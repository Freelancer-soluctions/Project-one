# Spec Delta: ci-dag-matrix-fanout

## Purpose

Implementar dynamic matrix fan-out para los test lanes monolíticos del pipeline CI, paralelizando la ejecución de tests por paquete/shard afectado.

## ADDED Requirements

### Requirement: Test discovery job

El pipeline SHALL incluir un job `test-discovery` que analice el diff del PR y emita un JSON de paquetes/shards afectados.

#### Scenario: Discovery on PR

- **WHEN** un PR modifica archivos en apps/client o apps/server
- **THEN** el job test-discovery SHALL emitir un output JSON con la lista de paquetes/shards afectados
- **Test:** Integration

#### Scenario: Discovery on merge_group or workflow_dispatch

- **WHEN** el evento es merge_group o workflow_dispatch (sin diff de PR)
- **THEN** el job test-discovery SHALL emitir todos los paquetes/shards (suite completa)
- **Test:** Integration

#### Scenario: Discovery on empty diff

- **WHEN** un PR no modifica ningún archivo en apps/client, apps/server, o e2e
- **THEN** el job test-discovery SHALL emitir un matrix con al menos un shard (fallback: suite completa o noop) para evitar matrix vacío
- **Test:** Integration

### Requirement: Matrix fan-out for test lanes

Los jobs `test-unit-client` y `test-unit-server` SHALL usar `strategy.matrix` con `fromJSON()` para fan-out paralelo.

#### Scenario: Matrix execution

- **WHEN** test-discovery emite N paquetes/shards
- **THEN** N jobs paralelos SHALL ejecutar, cada uno corriendo los tests de su paquete/shard
- **Test:** Integration

#### Scenario: Matrix limit compliance

- **WHEN** el número de paquetes/shards excede 256
- **THEN** el sistema SHALL fallar con error claro (límite GHA) en lugar de ejecutar parcialmente
- **Test:** Integration

### Requirement: Matrix fan-out integration with aggregators

Los aggregators SHALL esperar a que todos los jobs del matrix completen antes de evaluar el veredicto.

#### Scenario: Aggregator waits for matrix

- **WHEN** un matrix fan-out está en ejecución
- **THEN** el aggregator correspondiente (prebuild-tests-complete) SHALL esperar a que todos los jobs del matrix terminen
- **Test:** Integration

### Requirement: Backward compatibility

El matrix fan-out SHALL ser transparente para los consumidores downstream (aggregators, ci-complete).

#### Scenario: Downstream compatibility

- **WHEN** se activa el matrix fan-out
- **THEN** los nombres de los jobs en ci-complete.needs SHALL mantenerse compatibles (o actualizarse coordinadamente)
- **Test:** Integration
