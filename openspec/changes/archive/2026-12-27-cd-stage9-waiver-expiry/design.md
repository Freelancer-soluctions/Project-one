# Design - cd-stage9-waiver-expiry

## Decisiones

- **Regla**: waiver con fecha vencida bloquea (fail-closed).
- **Implementación**: check en release-readiness-report.mjs (o en el gate Stage 9) que compara deadline contra Date.now().
- **Fuente del register**: ci-stage7-release-readiness-report (Waiver/known-issues register).

## ADR/RFC

- ADR: Waiver vencido bloquea (caja Stage 9 item 5, regla de diseño propia).

## Veredicto

- **Bloqueante** (fail-closed).
