## Why

`ci-contract-pact` delega `can-i-deploy` y `record-deployment` en un change `ci-contract-pact-broker` que no existe. Sin dueño, estos dos items quedan sin cobertura. Además, la implementación requiere Pact Broker + consumidor externo (precondición declarada en `ci-contract-pact/design.md`).

## What Changes

- Crear el change que cubre `can-i-deploy` (PR rama main y por entorno ANTES de Stage 6/10) y `record-deployment` (POST-deploy).
- Declarar la precondición: Pact Broker + consumidor externo (§23.3: "solo si hay consumidor separado").
- Alinear con `ci-contract-pact` (proveedor en PR).

## Capabilities

### New Capabilities

- `ci-contract-pact-broker`: can-i-deploy + record-deployment (condicionado a Pact Broker + consumidor externo).

## Impact

- Specs/docs; sin cambios de código directos hasta cumplir la precondición.
- No afecta producción.

## Non-goals

- No implementa el broker ni el consumidor (fuera de alcance).
- No activa `can-i-deploy` hasta cumplir la precondición.
