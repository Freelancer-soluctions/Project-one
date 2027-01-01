# Policy-as-code: Ingress público con wafv2-acl-arn (Stage 6/9)

## Why

El AWS Load Balancer Controller crea el ALB cuando el Ingress lleva la clase `alb`. La web ACL se asocia con la anotación `alb.ingress.kubernetes.io/wafv2-acl-arn`. Sin esa anotación, el controller DESASOCIA la web ACL (GHSA advisory). Esto permite una regla de política en Stage 6 o 9 (Conftest/Kyverno): "el Ingress público debe llevar esa anotación". Es propuesta propia, no verificada en una guía.

## What Changes

- Añadir regla de policy-as-code (Conftest/Kyverno/OPA) que verifica que todo Ingress público (class alb) declare `wafv2-acl-arn`.

## Capabilities

- New: cd-stage9-policy-waf-ingress

## Impact

- Affected workflows: .github/workflows/ (Stage 6/9 deploy jobs)
- Affected scripts: scripts/ci/ (policy checks)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md (Stage 6/9 boxes)

## Consumidores

- Stage 6 (deploy staging) y Stage 9 (approval/governance).

## Deltas consolidados (caja)

- Stage 8 SECURITY re-verificación: protección configurada → IaC (anotación wafv2-acl-arn verificada con política en Stage 6/9).

## Non-goals

- No configurar WAF ni asociar web ACL (eso es IaC, fuera de este change).
- No cubrir NLB ni CloudFront (Prowler elbv2 solo cubre ALB).

## Riesgos

- Si el cluster no usa ALB (otro ingress controller), la regla no aplica.

## Dependencias

- Stage 6 manifest render + apply (push, ECS Fargate) o Stage 9 policy-as-code

## Veredicto blocking/advisory

- Bloqueante (sin ella, un ALB queda sin WAF silenciosamente).
  """
