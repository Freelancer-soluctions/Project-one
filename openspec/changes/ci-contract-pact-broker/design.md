## Contexto

Change delegado por `ci-contract-pact` para `can-i-deploy` y `record-deployment`.

## Decisiones

- `can-i-deploy` corre en PR (rama main) y por entorno antes de Stage 6/10.
- `record-deployment` corre POST-deploy (fuera del stage).

## Migración / Rollback

- Solo specs/docs.
