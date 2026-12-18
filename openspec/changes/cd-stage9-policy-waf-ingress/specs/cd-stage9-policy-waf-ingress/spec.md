# Spec - cd-stage9-policy-waf-ingress

## ADDED Requirements

### Requirement: Ingress publico con wafv2-acl-arn MUST

Todo Ingress con ingressClassName: alb (publico) DEBE declarar la anotacion alb.ingress.kubernetes.io/wafv2-acl-arn. Sin ella, el controller desasocia la web ACL. MUST be enforced.

#### Scenario: Ingress sin anotacion -> fail

- WHEN an Ingress with class alb lacks wafv2-acl-arn
- THEN the policy gate fails (fail-closed).

#### Scenario: Ingress con anotacion -> pass

- WHEN an Ingress with class alb declares wafv2-acl-arn
- THEN the policy gate passes.

### Requirement: Policy as code en Stage 9 (obligatorio) con duplicado opcional en Stage 6

La regla MUST ejecutarse en el pipeline de Stage 9 (approval/governance) sobre el manifest renderizado (obligatorio). Stage 6 (deploy) PUEDE ejecutar el mismo check como duplicado opcional. No solo en el cluster.

#### Scenario: Manifest renderizado validado

- WHEN the manifest is rendered
- THEN the policy check runs before apply.
