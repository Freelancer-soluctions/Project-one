# Design - cd-stage10-iac-apply

## Decisiones

- D1: Deteccion de cambio de infra via diff de terraform (plan no vacio); si no hay cambios, el job registra N/A (exit 0) y el agregador lo cuenta como success.
- D2: El plan se guarda como artifact (plan.tfplan) con retention; terraform show genera evidencia legible.
- D3: apply consume EXCLUSIVAMENTE el archivo guardado (terraform apply plan.tfplan); nunca re-plan en apply.
- D4: Gate destroy/replace: si el plan contiene destroy o replace, el job se pausa y exige confirmacion explicita (workflow_dispatch o environment protection); no auto-aplica.
- D5: N/A semantica: job exit 0 con output N/A; agregador cuenta success (consistente con stage9 no-skip rule).
- D6: Credenciales: asume rol plan (read-only) para plan; rol apply (mutacion) solo tras gate Stage 9.

## ADR/RFC

- ADR: cd-stage10-iac-apply implementa item de la caja DEPLOY Stage 10 (§14.9).

## Threat model

- Fail-closed en precondiciones; sin bypass; gates de produccion no se saltan.

## Agregador

- Registrado en stage10-deploy-\* aggregator (dueño: cd-stage10-deploy-aggregator-topology). Membership declarada aqui; el registro (needs) solo lo escribe el owner.

## Archivos afectados

- .github/workflows/deploy.yml
- scripts/ci/ (nuevo script del change)
- docs/ci-cd/ci-cd-pipeline-empresarial.md
- docs/traceability/cd-stage10-iac-apply.md

## Review findings

- Review findings: pendiente de re-review tras amendments.

## Veredicto

- **Bloqueante si hay cambio de infra; N/A si no**.
