# Design - cd-stage9-approval-workflow-dispatch

## Decisiones

- **Gate**: `workflow_dispatch` con aprobador registrado (vars.STAGE9_APPROVER_ALLOWLIST) cuando el repo es privado en Free (environments/required reviewers no disponibles).
- **Original**: dejar `environment: production` como comentario `#` en deploy.yml (ya aplicado).
- **Confirmar plan del repo** (público vs privado) antes de implementar.

## Alternativas consideradas

- GitHub Environments required reviewers: no disponible en privado+Free (confirmado por docs GitHub).

## ADR/RFC

- ADR: Stage 9 approval gate (caja Stage 9 item 8).

## Threat model

- El gate humano es compliance (SoD); workflow_dispatch con allowlist reduce riesgo de aprobación no autorizada.

## Veredicto

- **Bloqueante** (sin esto el gate humano no existe hoy en privado+Free).
