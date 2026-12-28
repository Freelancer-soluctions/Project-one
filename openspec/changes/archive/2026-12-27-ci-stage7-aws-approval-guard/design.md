# Design - ci-stage7-aws-approval-guard

## Decisiones

- **Guard de job**: condición `if: vars.AWS_PENTEST_APPROVAL_REF != ''` en los jobs DAST active y burst. Si vacío → skip (fail-closed, tinta stage7-security).
- **Precondición documentada**: §67.1 contiene el bloque "Precondición AWS"; §66.2 contiene la regla DAST+AWS.
- **Fuente**: aws.amazon.com/security/penetration-testing (EKS no figura en permitted services; request flooding prohibido; Simulated Events ≥2 semanas).

## Alternativas consideradas

- Job de verificación explícito (aws-pentest-approval-check): descartado en favor de guard simple en los jobs existentes (menos complejidad, mismo efecto fail-closed).

## ADR/RFC

- ADR: DAST activo y ráfaga solo con confirmación escrita de AWS Support o formulario Simulated Events (caja Stage 7 item 3).

## Agregador

- Registrado en `stage7-security` aggregator (ya existe).

## Veredicto

- **Bloqueante externo** (antes de habilitar DAST activo/burst real).
