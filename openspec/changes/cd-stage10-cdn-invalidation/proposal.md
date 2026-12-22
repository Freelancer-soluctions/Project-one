# cd-stage10-cdn-invalidation

## Why

Implementa el item correspondiente de la caja DEPLOY (Stage 10 produccion) definida en docs/ci-cd/ci-cd-pipeline-empresarial.md §14.9 y el diagrama §23.3. CDN (solo si usan CloudFront; si no -> N/A): invalidacion SOLO de paths no versionados, despues de llegar al 100%. Assets con hash en el nombre no se invalidan. Contar paths contra los 1.000 gratis/mes de toda la cuenta AWS (un comodin cuenta como 1).

## What Changes

- CDN (solo si usan CloudFront; si no -> N/A): invalidacion SOLO de paths no versionados, despues de llegar al 100%. Assets con hash en el nombre no se invalidan. Contar paths contra los 1.000 gratis/mes de toda la cuenta AWS (un comodin cuenta como 1).

## Capabilities

- New: cd-stage10-cdn-invalidation

## Impact

- Affected workflows: .github/workflows/deploy.yml (Stage 10 DEPLOY)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md, docs/traceability/cd-stage10-cdn-invalidation.md
- Affected specs: openspec/specs/ (new capability)

## Consumidores

- Ninguno (terminal del flujo DEPLOY).

## Dependencias

- cd-stage10-canary-analysis-rollback
- cd-stage10-deploy-aggregator-topology

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.
- No implementar la fase CONTRACT (diferida a cd-stage10-contract-migrations, release posterior).

## Riesgos

- Cuota de 1.000 paths/mes excedida -> costo; mitigacion: contador.

## Veredicto blocking/advisory

- Bloqueante si CloudFront en uso; no bloquea el release (advisory post-100%)
