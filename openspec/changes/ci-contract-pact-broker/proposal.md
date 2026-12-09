## Why

`ci-contract-pact` delega `can-i-deploy` (PR rama main y por entorno ANTES de Stage 6/10) y `record-deployment` (POST-deploy, fuera del stage) en un change `ci-contract-pact-broker` que no existe. Sin dueño, estos dos items quedan sin cobertura.

## What Changes

- Crear el change que cubre `can-i-deploy` (PR main + por entorno antes de Stage 6/10) y `record-deployment` (POST-deploy).
- Alinear con `ci-contract-pact` (proveedor en PR).

## Capabilities

### New Capabilities

- `ci-contract-pact-broker`: can-i-deploy + record-deployment.

## Impact

- Specs/docs; sin cambios de código directos.
- No afecta producción.
