# Design - cd-stage9-policy-waf-ingress

## Decisiones

- **Herramienta**: Conftest (policy-as-code sobre manifests renderizados). Stage 9 = obligatorio; Stage 6 = check duplicado opcional (según §70.2).
- **Regla**: todo Ingress con `ingressClassName: alb` (público) DEBE declarar la anotación `alb.ingress.kubernetes.io/wafv2-acl-arn`.
- **Fail-closed**: si la anotación falta → el deploy se bloquea.

## Agregador

- Registrado en el pipeline de Stage 9 (approval/governance) como job bloqueante. Stage 6 puede ejecutar el mismo check como duplicado opcional.

## Alternativas consideradas

- Verificación manual en PR: descartado (no auditable, no fail-closed).
- Admission controller en cluster: complementario, no reemplaza el gate de CI.

## ADR/RFC

- ADR: Ingress público con wafv2-acl-arn (caja Stage 8 SECURITY re-verificación, cambios en otros stages).

## Threat model

- Sin WAF, el ALB queda expuesto a ataques (OWASP). La regla previene despliegue de Ingress sin protección.

## Veredicto

- **Bloqueante**.
