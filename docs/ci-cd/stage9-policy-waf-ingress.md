# Stage 9 — Policy WAF Ingress (wafv2-acl-arn)

Change `cd-stage9-policy-waf-ingress`. **Bloqueante**. Regla de
policy-as-code: todo Ingress público con clase `alb` DEBE declarar la
anotación `alb.ingress.kubernetes.io/wafv2-acl-arn`. Sin esa anotación, el
AWS Load Balancer Controller desasocia la web ACL (advisory GHSA).

## 1. Regla

- Aplica a `kind: Ingress` con clase `alb` (vía `spec.ingressClassName: alb`
  o anotación legacy `kubernetes.io/ingress.class: alb`).
- Exige la anotación `alb.ingress.kubernetes.io/wafv2-acl-arn` con valor no
  vacío. Si falta o está vacía → FAIL (fail-closed).
- Ingress con otra clase (nginx, etc.) y recursos que no son Ingress no
  aplican (no bloquean). Si no hay Ingress alb en los manifests, pasa con
  0 verificados.
- Entrada inexistente, sin `--input`, o YAML/JSON inválido → FAIL.

## 2. Archivos

- `scripts/ci/policy-waf-ingress.mjs`: gate ejecutable (Node, sin
  dependencias externas salvo `yaml`). Escanea YAML/JSON (multi-documento,
  `kind: List`) bajo `--input` (repetible). Emite
  `stage9-reports/policy-waf-ingress.json` (`kind:
stage9-policy-waf-ingress`) con `verdict`, `scannedFiles`,
  `checkedIngresses`, `ignoredIngresses`, `ingresses[]` y `errors[]`. Exit 0
  PASS, 1 FAIL.
- `policies/waf-ingress.rego`: la misma regla como policy-as-code
  (Conftest/OPA/Kyverno), `package main`, `deny[msg]` cuando falta o está
  vacía la anotación.

## 3. Workflow

Job `cd-stage9-policy-waf-ingress` en `.github/workflows/deploy.yml`
(Stage 9 SECURITY):

- `needs: [deploy-staging]`, `if: always()`, `timeout-minutes: 5`.
- Ejecuta `node scripts/ci/policy-waf-ingress.mjs --input
"${STAGE9_INGRESS_MANIFEST_PATH}" --out stage9-reports/policy-waf-ingress.json`
  con `vars.STAGE9_INGRESS_MANIFEST_PATH` (default `deploy`).
- Sube `evidence-stage9-policy-waf-ingress-<run_id>` (`if: always()`,
  retención 90 d).
- Registrado en `stage9-security.needs`. Un fallo tinté `stage9-security` →
  `stage9-complete` → `deploy-production` bloqueado.

## 4. Pruebas

`scripts/ci/policy-waf-ingress.test.mjs`: Ingress alb sin anotación → FAIL;
con anotación → PASS; anotación vacía → FAIL; clase legacy alb; clase no alb
ignorada; `kind: List`; multi-documento YAML; YAML inválido → FAIL; input
inexistente / sin input → FAIL; CLI PASS/FAIL (exit 0/1); rego con la regla;
wiring del job y del agregador `stage9-security`.
