# postbuild-security-aggregator Specification

## Purpose

Veredicto propio de la seguridad post-build de Stage 4, separado del agregador de testing.

## Requirements

### Requirement: Agregador de seguridad post-build

El pipeline SHALL exponer `postbuild-security-complete` con los gates de seguridad de Stage 4:
`security-functional`, `schemathesis-blackbox`, `zap-baseline`, `image-secret-scan` y
`container-hardening`.

#### Scenario: Todos los gates verdes

- **WHEN** los cinco gates de seguridad terminan en success o con skip path-scoped autorizado
- **THEN** `postbuild-security-complete` pasa

#### Scenario: Un gate rojo

- **WHEN** cualquiera de los cinco gates falla
- **THEN** `postbuild-security-complete` falla

### Requirement: Separación de testing

`postbuild-tests-complete` NO SHALL agregar los gates de seguridad; su contrato queda limitado a testing.

#### Scenario: Tests sin seguridad

- **WHEN** se evalúa `postbuild-tests-complete`
- **THEN** sus `needs` no incluyen `security-functional`, `schemathesis-blackbox`, `zap-baseline`,
  `image-secret-scan` ni `container-hardening`

### Requirement: Veredicto raíz

`ci-complete` SHALL depender de `postbuild-security-complete` además de los demás agregadores.

#### Scenario: Seguridad bloquea el merge

- **WHEN** `postbuild-security-complete` falla
- **THEN** `ci-complete` falla y el merge queda bloqueado

### Requirement: Skip path-scoped seguro

El veredicto SHALL autorizar el `skipped` de un gate de seguridad solo si el área `server`/`shared` no
cambió; cualquier skip sin esa justificación SHALL fallar (fail-closed).

#### Scenario: Sin cambios de server

- **WHEN** `repo-discovery` indica `server=false` y `shared=false`
- **THEN** un gate de seguridad saltado está autorizado

#### Scenario: Cambios de server

- **WHEN** `repo-discovery` indica `server=true` o `shared=true`
- **THEN** un gate de seguridad saltado falla el agregador
