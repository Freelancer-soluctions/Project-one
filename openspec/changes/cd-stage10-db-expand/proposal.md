# cd-stage10-db-expand

## Why

Implementa el item correspondiente de la caja DEPLOY (Stage 10 produccion) definida en docs/ci-cd/ci-cd-pipeline-empresarial.md §14.9 y el diagrama §23.3. DB Migrations EXPAND en produccion: solo cambios compatibles hacia atras con la version vieja y la nueva (la version vieja sigue sirviendo durante canary y tras rollback). Reutiliza la politica expand-only de Stage 6 (migration-expand-guard.mjs).

## What Changes

- DB Migrations EXPAND en produccion: solo cambios compatibles hacia atras con la version vieja y la nueva (la version vieja sigue sirviendo durante canary y tras rollback). Reutiliza la politica expand-only de Stage 6 (migration-expand-guard.mjs).

## Capabilities

- New: cd-stage10-db-expand

## Impact

- Affected workflows: .github/workflows/deploy.yml (Stage 10 DEPLOY)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md, docs/traceability/cd-stage10-db-expand.md
- Affected specs: openspec/specs/ (new capability)

## Consumidores

- cd-stage10-canary-strategy

## Dependencias

- cd-stage10-iac-apply
- cd-stage10-deploy-aggregator-topology

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.
- No implementar la fase CONTRACT (diferida a cd-stage10-contract-migrations, release posterior).

## Riesgos

- Migracion larga bloquea el deploy; mitigacion: timeouts y locking.
- Drift de schema entre entornos.

## Veredicto blocking/advisory

- Bloqueante
