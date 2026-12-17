# Security gate Stage 9 (consume DAST + Prowler)

## Why

Job que descarga artifacts Stage 7 SECURITY (DAST + Prowler) y emite veredicto fail-closed por severidad.

## What Changes

- Consume artifacts ya producidos por ci-stage7-dast-active-scan y ci-stage7-cloud-posture-prowler.

## Capabilities

- New: cd-stage9-security-gate

## Impact

- Affected workflows: .github/workflows/ (Stage 7/8/9/11 pipelines)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md
- Affected specs: openspec/specs/ (new capabilities)

## Consumidores

- Stages 9, 10 y 11 consumen los artifacts producidos por este change (cuando aplica).

## Deltas consolidados (caja)

- Consume artifacts ya producidos por ci-stage7-dast-active-scan y ci-stage7-cloud-posture-prowler.

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.

## Riesgos

- Precondiciones externas (AWS, BTF, visibilidad del repo) pueden bloquear la habilitacion.

## Deltas consolidados (re-verificación Stage 8 SECURITY)

- Policy-as-code: regla "Ingress público debe llevar la anotación alb.ingress.kubernetes.io/wafv2-acl-arn" (ALB + WAF), verificable con Conftest/Kyverno (Stage 6 o 9).

## Dependencias

- ci-stage7-dast-active-scan, ci-stage7-cloud-posture-prowler

## Veredicto blocking/advisory

- Bloqueante
