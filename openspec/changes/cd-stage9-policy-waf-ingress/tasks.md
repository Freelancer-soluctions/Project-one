# Tasks - cd-stage9-policy-waf-ingress

## 1. Implementación

- [ ] 1.1 Crear regla Conftest/Kyverno/OPA sobre Ingress con class alb
- [ ] 1.2 Verificar anotación alb.ingress.kubernetes.io/wafv2-acl-arn presente
- [ ] 1.3 Integrar en Stage 6 (deploy) o Stage 9 (approval) pipeline

## 2. Verificación

- [ ] 2.1 Test con Ingress sin anotación → fail; con anotación → pass
- [ ] 2.2 openspec validate cd-stage9-policy-waf-ingress
- [ ] 2.3 Actualizar docs/traceability/cd-stage9-policy-waf-ingress.md
      """
