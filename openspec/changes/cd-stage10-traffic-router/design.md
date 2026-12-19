# Design - cd-stage10-traffic-router

## Decisiones

- D1: ALB es el path bloqueante por defecto (AWS LB Controller >=1.1.5, IP mode, --aws-region, permisos ELB de lectura).
- D2: Gateway API es advisory hasta cerrar la decision ALB vs Gateway API (spike task).
- D3: El router job verifica que el controller tenga los permisos ELB de lectura y que el target group este healthy.
- D4: Sin router, el canary corre en modo best-effort por replica y se documenta.
- D5: Incluir tarea de decision (spike) con ADR para cerrar ALB vs Gateway API.

## ADR/RFC

- ADR: cd-stage10-traffic-router implementa item de la caja DEPLOY Stage 10 (§14.9).

## Threat model

- Fail-closed en precondiciones; sin bypass; gates de produccion no se saltan.

## Agregador

- Registrado en stage10-deploy-\* aggregator (dueño: cd-stage10-deploy-aggregator-topology). Membership declarada aqui; el registro (needs) solo lo escribe el owner.

## Archivos afectados

- .github/workflows/deploy.yml
- scripts/ci/ (nuevo script del change)
- docs/ci-cd/ci-cd-pipeline-empresarial.md
- docs/traceability/cd-stage10-traffic-router.md

## Review findings

- Review findings: pendiente de re-review tras amendments.

## Veredicto

- **Bloqueante para ALB; advisory para Gateway API hasta decision**.
