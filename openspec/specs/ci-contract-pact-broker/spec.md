# ci-contract-pact-broker Specification

## Purpose

`can-i-deploy` y `record-deployment` delegados por `ci-contract-pact`, condicionados a Pact Broker y a un
consumidor externo. Change documental y diferido: no activa jobs hasta cumplir la precondición. Es un
carril paralelo e independiente de Stage 4.

## Requirements

### Requirement: Precondición de activación

La activación de `can-i-deploy`/`record-deployment` SHALL requerir simultáneamente un consumidor externo
real, un Pact Broker accesible desde CI y la publicación de pacts al Broker.

#### Scenario: Precondición incompleta

- **WHEN** no existe consumidor externo o no hay Broker configurado
- **THEN** no se añaden jobs, environments ni secretos obligatorios
- **AND** el pipeline intra-workspace de `ci-contract-pact` sigue funcionando sin Broker

#### Scenario: Precondición completa

- **WHEN** existen consumidor externo, Broker y publicación de pacts
- **THEN** se activan los gates de este change
- **AND** la falta de credenciales al estar activados falla de forma explícita, nunca skip silencioso

### Requirement: Independiente de Stage 4

`can-i-deploy` y `record-deployment` SHALL operar como carril paralelo independiente: NO SHALL entrar en
`postbuild-tests-complete` ni modificar la caja de tests de Stage 4, que sigue siendo propiedad de
`ci-contract-pact`.

#### Scenario: Activación sin acoplar Stage 4

- **WHEN** se activan los gates del Broker
- **THEN** `postbuild-tests-complete` conserva sus `needs` y su veredicto
- **AND** el resultado de `can-i-deploy` gatea el merge/deploy por su propio carril

### Requirement: can-i-deploy en PR

`can-i-deploy` SHALL ejecutarse en PR contra la rama `main`, usando como versión el SHA del commit, y
SHALL ser blocking antes del merge.

#### Scenario: PR compatible

- **WHEN** el SHA del PR es compatible con `main` en el Broker
- **THEN** `can-i-deploy --to-branch main` pasa
- **AND** el gate de merge puede continuar

#### Scenario: PR incompatible

- **WHEN** el SHA del PR no es compatible con `main`
- **THEN** `can-i-deploy` falla
- **AND** el fallo no se reintenta como si fuera un error de red

### Requirement: can-i-deploy por entorno

`can-i-deploy` SHALL ejecutarse por entorno ANTES de Stage 6 (staging) y Stage 10 (production), como gate
pre-deploy blocking.

#### Scenario: Deploy bloqueado

- **WHEN** la versión no es compatible con el entorno destino
- **THEN** el deploy no arranca
- **AND** la evidencia del CLI queda subida como artifact

### Requirement: record-deployment POST-deploy

`record-deployment` SHALL ejecutarse únicamente después de un deploy exitoso, por entorno y con el SHA
desplegado.

#### Scenario: Deploy exitoso

- **WHEN** el deploy a un entorno termina con health/readiness verde
- **THEN** se registra `record-deployment` para ese entorno y SHA

#### Scenario: Deploy fallido

- **WHEN** el deploy falla o se revierte
- **THEN** no se registra el deployment
- **AND** un fallo del propio `record-deployment` alerta y se reintenta sin revertir la app

### Requirement: Sin duplicar la verificación del proveedor

`can-i-deploy` NO SHALL sustituir la verificación del proveedor de `ci-contract-pact`; ambas SHALL
coexistir cuando haya consumidor externo.

#### Scenario: Coexistencia

- **WHEN** se activa el Broker
- **THEN** `contract-pact` sigue verificando los pacts contra la imagen del Stage 3
- **AND** `can-i-deploy` añade la comprobación de compatibilidad registrada en el Broker
- **AND** cada uno conserva su propio veredicto, sin fusionarse en el agregador de Stage 4
