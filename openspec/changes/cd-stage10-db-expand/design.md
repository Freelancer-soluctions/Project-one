# Design - cd-stage10-db-expand

## Decisiones

- D1: Solo migraciones aditivas (ADD COLUMN, CREATE TABLE/INDEX, ADD CONSTRAINT nullable) se ejecutan en EXPAND.
- D2: Reutiliza scripts/ci/migration-expand-guard.mjs de Stage 6; no se duplica la logica.
- D3: La migracion corre tras IaC apply y antes del deploy de app (canary).
- D4: Fail-closed si la migracion no es expand-only o si falla al aplicarse.
- D5: Rollback de la migracion no es necesario: EXPAND es compatible con version vieja y nueva.
- D6: CONTRACT (DROP/RENAME) queda fuera de este release (change diferido cd-stage10-contract-migrations).

## ADR/RFC

- ADR: cd-stage10-db-expand implementa item de la caja DEPLOY Stage 10 (§14.9).

## Threat model

- Fail-closed en precondiciones; sin bypass; gates de produccion no se saltan.

## Agregador

- Registrado en stage10-deploy-\* aggregator (dueño: cd-stage10-deploy-aggregator-topology). Membership declarada aqui; el registro (needs) solo lo escribe el owner.

## Archivos afectados

- .github/workflows/deploy.yml
- scripts/ci/ (nuevo script del change)
- docs/ci-cd/ci-cd-pipeline-empresarial.md
- docs/traceability/cd-stage10-db-expand.md

## Review findings

- Review findings: pendiente de re-review tras amendments.

## Veredicto

- **Bloqueante**.
