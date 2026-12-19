# Design - cd-stage10-canary-analysis-rollback

## Decisiones

- D1: Toda successCondition exige len(result) > 0 (fail-closed ante datos vacios).
- D2: Umbrales de error/latencia provienen del baseline de Stage 8 (versionado).
- D3: Minimo de requests antes de puntuar [valor a definir] — advisory hasta definir el valor; una vez definido, bloqueante.
- D4: Inconcluso pausa el rollout en su paso hasta decision humana (resume/abort); no auto-aprueba.
- D5: Fallo aborta y el analisis de fondo devuelve el peso del canary a 0 (Auto-rollback [FF]).
- D6: Poco trafico: extender duracion del paso o aceptar canary solo de salud (error/latencia gruesa); no prometer deteccion de regresiones sutiles.
- D7: Traffic shifting 5->25->50->100%, cada paso con su propio analysis.

## ADR/RFC

- ADR: cd-stage10-canary-analysis-rollback implementa item de la caja DEPLOY Stage 10 (§14.9).

## Threat model

- Fail-closed en precondiciones; sin bypass; gates de produccion no se saltan.

## Agregador

- Registrado en stage10-deploy-\* aggregator (dueño: cd-stage10-deploy-aggregator-topology). Membership declarada aqui; el registro (needs) solo lo escribe el owner.

## Archivos afectados

- .github/workflows/deploy.yml
- scripts/ci/ (nuevo script del change)
- docs/ci-cd/ci-cd-pipeline-empresarial.md
- docs/traceability/cd-stage10-canary-analysis-rollback.md

## Review findings

- Review findings: pendiente de re-review tras amendments.

## Veredicto

- **Bloqueante, excepto umbral minimo de requests: advisory hasta definir el valor**.
