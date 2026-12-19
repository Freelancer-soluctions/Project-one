# Tasks - cd-stage9-policy-waf-ingress

## 1. Implementación

- [x] 1.1 Crear regla Conftest/Kyverno/OPA sobre Ingress con class alb — `policies/waf-ingress.rego` + gate ejecutable `scripts/ci/policy-waf-ingress.mjs`.
- [x] 1.2 Verificar anotación alb.ingress.kubernetes.io/wafv2-acl-arn presente — FAIL fail-closed si falta o está vacía.
- [x] 1.3 Integrar en Stage 6 (deploy) o Stage 9 (approval) pipeline — job `cd-stage9-policy-waf-ingress` en `deploy.yml` + `stage9-security.needs`.

## 2. Verificación

- [x] 2.1 Test con Ingress sin anotación → fail; con anotación → pass — `scripts/ci/policy-waf-ingress.test.mjs` (11 tests, incl. CLI).
- [x] 2.2 openspec validate cd-stage9-policy-waf-ingress.
- [x] 2.3 Actualizar docs/traceability/cd-stage9-policy-waf-ingress.md.
      """
