# Design - cd-stage9-security-gate

## Decisiones

- **Job**: descarga artifacts Stage 7 SECURITY (DAST + Prowler) y emite veredicto fail-closed por severidad.
- **Inputs**: evidence-security-dast-active-scan, evidence-security-cloud-posture-prowler-\* (ya producidos por ci-stage7-dast-active-scan y ci-stage7-cloud-posture-prowler).
- **Threshold**: configurable (default: 0 críticos/altos).

## ADR/RFC

- ADR: Security gate consume Stage 7 SECURITY artifacts (caja Stage 9 item 7).

## Threat model

- Verificación de vulnerabilidades en staging; el gate bloquea promoción a producción si hay hallazgos críticos.

## Agregador

- Registrado en `stage9-*` aggregator (a crear, dueño: cd-stage9-approval-workflow-dispatch o este change).

## Veredicto

- **Bloqueante**.
