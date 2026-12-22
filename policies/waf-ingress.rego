package main

# Policy-as-code (Conftest/OPA/Kyverno): todo Ingress público con
# ingressClassName: alb DEBE declarar la anotación
# alb.ingress.kubernetes.io/wafv2-acl-arn. Sin ella, el AWS Load Balancer
# Controller DESASOCIA la web ACL (GHSA advisory).
# Change `cd-stage9-policy-waf-ingress`. El gate ejecutable en CI es
# `scripts/ci/policy-waf-ingress.mjs` (misma regla, sin dependencias externas).

waf_annotation := "alb.ingress.kubernetes.io/wafv2-acl-arn"

ingress_class := input.spec.ingressClassName

annotations := input.metadata.annotations

is_alb_ingress {
	input.kind == "Ingress"
	ingress_class == "alb"
}

# Compatibilidad con la anotación legacy de clase.
is_alb_ingress {
	input.kind == "Ingress"
	object.get(annotations, "kubernetes.io/ingress.class", "") == "alb"
}

waf_arn := annotations[waf_annotation]

deny[msg] {
	is_alb_ingress
	not waf_arn
	msg := sprintf(
		"Ingress %s con ingressClassName: alb sin anotación %s (fail-closed)",
		[input.metadata.name, waf_annotation],
	)
}

deny[msg] {
	is_alb_ingress
	waf_arn == ""
	msg := sprintf(
		"Ingress %s con ingressClassName: alb con anotación %s vacía (fail-closed)",
		[input.metadata.name, waf_annotation],
	)
}
