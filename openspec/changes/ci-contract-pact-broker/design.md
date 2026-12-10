## Contexto

Change delegado por `ci-contract-pact` para `can-i-deploy` y `record-deployment`.

## Decisiones

- Precondición: Pact Broker + consumidor externo (§23.3).
- `can-i-deploy` corre en PR (rama main) y por entorno antes de Stage 6/10.
- `record-deployment` corre POST-deploy (fuera del stage).
- Hasta cumplir la precondición, el change permanece como placeholder diferido.

## Migración / Rollback

- Solo specs/docs.
