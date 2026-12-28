# cd-stage9-policy-waf-ingress Specification

## Purpose

TBD - created by archiving change cd-stage9-policy-waf-ingress. Update Purpose after archive.

## Requirements

### Requirement: Ingress publico con wafv2-acl-arn MUST

Todo Ingress con ingressClassName: alb (publico) DEBE declarar la anotacion alb.ingress.kubernetes.io/wafv2-acl-arn. Sin ella, el controller desasocia la web ACL. MUST be enforced.

#### Scenario: Ingress sin anotacion -> fail

- WHEN an Ingress with class alb lacks wafv2-acl-arn
- THEN the policy gate fails (fail-closed).

#### Scenario: Ingress con anotacion -> pass

- WHEN an Ingress with class alb declares wafv2-acl-arn
- THEN the policy gate passes.

### Requirement: Policy as code en Stage 6/9

La regla MUST ejecutarse en el pipeline (Stage 6 deploy o Stage 9 approval) sobre el manifest renderizado, no solo en el cluster.

#### Scenario: Manifest renderizado validado

- WHEN the manifest is rendered
- THEN the policy check runs before apply.
  """
