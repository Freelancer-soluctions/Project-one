## Contexto

Change delegado por `ci-contract-pact` para `can-i-deploy` y `record-deployment`.

## Decisiones

- Precondición: Pact Broker + consumidor externo (§23.3).
- `can-i-deploy` corre en PR (rama main) y por entorno antes de Stage 6/10.
- `record-deployment` corre POST-deploy (fuera del stage).
- Hasta cumplir la precondición, el change permanece como placeholder diferido.

## Threat model (N/A — CI/docs, con secretos condicionales)

- `PACT_BROKER_TOKEN` solo en runtime (secrets de GitHub), nunca en build-args.
- PRs de fork: guard de fork-PR (secrets no disponibles) → job falla explícitamente.
- Sin secretos del repo en el job; permisos mínimos.

## Migración / Rollback

- Solo specs/docs. Referencia detallada: `docs/ci-cd/contract-pact-broker.md` (§3–§8).
