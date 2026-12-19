# Design - cd-stage10-roll-forward-hotfix

## Decisiones

- D1: Roll-forward se usa cuando el rollback ya no es seguro: se ejecuto CONTRACT o hay datos escritos en formato nuevo.
- D2: En caso contrario, se prefiere rollback (auto-rollback [FF]).
- D3: El hotfix-forward pasa por el mismo pipeline con el checklist reducido de Stage 9 (cd-stage9-acceptance-verification ruta hotfix).
- D4: Decision documentada como regla; enforcement via job determinista cd-stage10-roll-forward-policy-check (aplica la regla y emite PASS/FAIL) como member de stage10-deploy-analysis. La ejecucion del hotfix sigue siendo manual (workflow_dispatch).

## ADR/RFC

- ADR: cd-stage10-roll-forward-hotfix implementa item de la caja DEPLOY Stage 10 (§14.9).

## Threat model

- Fail-closed en precondiciones; sin bypass; gates de produccion no se saltan.

## Agregador

- Registrado en stage10-deploy-\* aggregator (dueño: cd-stage10-deploy-aggregator-topology). Membership declarada aqui; el registro (needs) solo lo escribe el owner.

## Archivos afectados

- .github/workflows/deploy.yml
- scripts/ci/ (nuevo script del change)
- docs/ci-cd/ci-cd-pipeline-empresarial.md
- docs/traceability/cd-stage10-roll-forward-hotfix.md

## Review findings

- Review findings (2026-12-19, reviewer): enforcement determinista añadido; verdict bloqueante desde dia 1.

## Veredicto

- **Bloqueante (politica)**.
