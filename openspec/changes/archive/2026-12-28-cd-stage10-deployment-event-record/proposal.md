# cd-stage10-deployment-event-record

## Why

Implementa el item correspondiente del box GOVERNANCE (Stage 10 post-merge) definido en docs/ci-cd/ci-cd-pipeline-empresarial.md §14.11 y el diagrama §23.3. Deployment event record: registra que paso en produccion (no repite el Evidence manifest de Stage 7). Se escribe SIEMPRE (job if: always()), tambien en fallo, aborto y rollback. Deployments API con required_contexts: [] y auto_merge: false. Estados in_progress -> success/failure/inactive. Campos: inicio/fin, commit SHA, SHA del deploy anterior, digest, actor, estrategia, ref al record de Stage 9, resumen del canary (AnalysisRun), ref del plan IaC (o N/A), ref de migracion EXPAND, resultado del smoke, resultado final, marca rollback/roll-forward/hotfix, ID de cambio (PR/issue). Procedencia: attestation solo si repo publico o Enterprise Cloud; si no, digest + SHA-256 del manifiesto. Retencion: GitHub conserva estados previos 90 dias (el actual permanece) -> copia duradera a Stage 9 (archive) / Stage 11 (export).

## What Changes

- Deployment event record: registra que paso en produccion (no repite el Evidence manifest de Stage 7). Se escribe SIEMPRE (job if: always()), tambien en fallo, aborto y rollback. Deployments API con required_contexts: [] y auto_merge: false. Estados in_progress -> success/failure/inactive. Campos: inicio/fin, commit SHA, SHA del deploy anterior, digest, actor, estrategia, ref al record de Stage 9, resumen del canary (AnalysisRun), ref del plan IaC (o N/A), ref de migracion EXPAND, resultado del smoke, resultado final, marca rollback/roll-forward/hotfix, ID de cambio (PR/issue). Procedencia: attestation solo si repo publico o Enterprise Cloud; si no, digest + SHA-256 del manifiesto. Retencion: GitHub conserva estados previos 90 dias (el actual permanece) -> copia duradera a Stage 9 (archive) / Stage 11 (export).

## Capabilities

- New: cd-stage10-deployment-event-record

## Impact

- Affected workflows: .github/workflows/deploy.yml (Stage 10 GOVERNANCE)
- Affected scripts: scripts/ci/
- Affected docs: docs/ci-cd/ci-cd-pipeline-empresarial.md, docs/traceability/cd-stage10-deployment-event-record.md
- Affected specs: openspec/specs/ (new capability)

## Consumidores

- cd-stage10-immutable-release
- cd-stage10-dora-capture

## Dependencias

- cd-stage10-production-smoke
- cd-stage10-deploy-aggregator-topology

## Non-goals

- No calcula ni exporta DORA (Stage 11).
- No audit trail export / SBOM archival inmutable (Stage 11).
- No License Compliance final gate (movido a Stage 9).
- No FOSSA ni ServiceNow/Jira (sin presupuesto).

## Riesgos

- Deployments API en Free privado: si el environment debe existir de antemano (sin verificar).
- Permiso GITHUB_TOKEN deployments:write no comprobado.

## Veredicto blocking/advisory

- Bloqueante
