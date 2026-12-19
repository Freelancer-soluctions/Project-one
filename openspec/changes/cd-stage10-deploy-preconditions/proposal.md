# cd-stage10-deploy-preconditions

## Why

Implementa el item correspondiente de la caja DEPLOY (Stage 10 produccion) definida en docs/ci-cd/ci-cd-pipeline-empresarial.md §14.9 y el diagrama §23.3. Digest a desplegar == digest aprobado en Stage 9 y desplegado en staging (sin rebuild); gh attestation verify del digest antes de aplicar; Record PASS de Stage 9 vigente para ese digest; rol OIDC de produccion con trust sobre sub (y aud=sts.amazonaws.com), formato real del repo validado con job de prueba; credenciales de plan y apply separadas; un solo deploy a la vez: concurrency group cancel-in-progress:false, queue single (el run nuevo trae su propio record de Stage 9) o queue:max.

## What Changes

- Digest a desplegar == digest aprobado en Stage 9 y desplegado en staging (sin rebuild); gh attestation verify del digest antes de aplicar; Record PASS de Stage 9 vigente para ese digest; rol OIDC de produccion con trust sobre sub (y aud=sts.amazonaws.com), formato real del repo validado con job de prueba; credenciales de plan y apply separadas; un solo deploy a la vez: concurrency group cancel-in-progress:false, queue single (el run nuevo trae su propio record de Stage 9) o queue:max.

## Capabilities

- New: cd-stage10-deploy-preconditions

## Impact

- Affected workflows: .github/workflows/deploy.yml (Stage 10 DEPLOY)
- Affected scripts: scripts/ci/ (aggregators, guards)
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md, docs/traceability/cd-stage10-deploy-preconditions.md
- Affected specs: openspec/specs/ (new capability)

## Consumidores

- cd-stage10-deploy-aggregator-topology
- cd-stage10-iac-apply
- cd-stage10-db-expand

## Dependencias

cd-stage10-deploy-aggregator-topology (aterriza primero, patron D6; este change declara membership)

- cd-stage9-acceptance-verification
- cd-stage9-aggregator-topology

## Non-goals

- No introducir herramientas de pago ni cambios de infraestructura fuera de alcance.
- No implementar la fase CONTRACT (diferida a cd-stage10-contract-migrations, release posterior).

## Riesgos

- Trust sub mal capturado bloquea todo apply; rollback manual requerido.
- queue:single puede perder pendientes si no se configura queue:max.

## Veredicto blocking/advisory

- Bloqueante
