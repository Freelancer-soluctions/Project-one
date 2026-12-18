# Design - cd-stage9-policy-waf-ingress

## Decisiones

- **Regla**: todo Ingress con `ingressClassName: alb` (público) DEBE declarar la anotación `alb.ingress.kubernetes.io/wafv2-acl-arn`.
- **Herramienta**: Conftest/Kyverno/OPA sobre el manifest renderizado (Stage 6/9).
- **Fail-closed**: si la anotación falta → el deploy se bloquea.

## Alternativas consideradas

- Verificación manual en PR: descartado (no auditable, no fail-closed).
- Admission controller en cluster: complementario, no reemplaza el gate de CI.

## ADR/RFC

- ADR: Ingress público con wafv2-acl-arn (caja Stage 8 SECURITY re-verificación, cambios en otros stages).

## Threat model

- Sin WAF, el ALB queda expuesto a ataques (OWASP). La regla previene despliegue de Ingress sin protección.

## Veredicto

- **Bloqueante**.
  """
