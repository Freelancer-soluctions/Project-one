# cd-stage10-iac-apply

## Why

Implementa el item correspondiente de la caja DEPLOY (Stage 10 produccion) definida en docs/ci-cd/ci-cd-pipeline-empresarial.md §14.9 y el diagrama §23.3. IaC apply solo si hay cambio de infra; si no -> N/A registrado. terraform plan -out -> terraform show del plan guardado (evidencia) -> apply SOLO de ese archivo. Aplicar plan guardado no pide confirmacion (gate es record Stage 9). Si el plan incluye destroy/replace -> se detiene y exige confirmacion explicita [diseño propio].

## What Changes

- IaC apply solo si hay cambio de infra; si no -> N/A registrado. terraform plan -out -> terraform show del plan guardado (evidencia) -> apply SOLO de ese archivo. Aplicar plan guardado no pide confirmacion (gate es record Stage 9). Si el plan incluye destroy/replace -> se detiene y exige confirmacion explicita [diseño propio].

## Capabilities

- New: cd-stage10-iac-apply

## Impact

- Affected workflows: .github/workflows/deploy.yml (Stage 10 DEPLOY)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md, docs/traceability/cd-stage10-iac-apply.md
- Affected specs: openspec/specs/ (new capability)

## Consumidores

- cd-stage10-db-expand

## Dependencias

- cd-stage10-deploy-preconditions
- cd-stage10-deploy-aggregator-topology

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.
- No implementar la fase CONTRACT (diferida a cd-stage10-contract-migrations, release posterior).

## Riesgos

- terraform apply de plan stale si el estado cambio; mitigacion: plan justo antes de apply en el mismo job.
- Gate destroy bypass si se omite el check.

## Veredicto blocking/advisory

- Bloqueante si hay cambio de infra; N/A si no
