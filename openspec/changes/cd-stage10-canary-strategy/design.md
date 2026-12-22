# Design - cd-stage10-canary-strategy

## Decisiones

- D1: Canary es la estrategia por defecto para todos los servicios.
- D2: Blue-green y rolling solo se habilitan por servicio con registro documentado (ADR por servicio).
- D3: El rollout se define como Argo Rollouts Rollout CRD con steps de canary.
- D4: Si no hay router de trafico, el canary se limita a pesos por replica (best effort) y se documenta.
- D5: El strategy job valida que el Rollout CRD y el router esten listos antes de iniciar.

## ADR/RFC

- ADR: cd-stage10-canary-strategy implementa item de la caja DEPLOY Stage 10 (§14.9).

## Threat model

- Fail-closed en precondiciones; sin bypass; gates de produccion no se saltan.

## Agregador

- Registrado en stage10-deploy-\* aggregator (dueño: cd-stage10-deploy-aggregator-topology). Membership declarada aqui; el registro (needs) solo lo escribe el owner.

## Archivos afectados

- .github/workflows/deploy.yml
- scripts/ci/ (nuevo script del change)
- docs/ci-cd/ci-cd-pipeline-empresarial.md
- docs/traceability/cd-stage10-canary-strategy.md

## Review findings

- Review findings: pendiente de re-review tras amendments.

## Veredicto

- **Bloqueante (canary); alternativas opt-in**.
