# cd-stage10-deployment-event-record Specification

## Purpose

cd-stage10-deployment-event-record implements the corresponding item of the GOVERNANCE box (Stage 10 post-merge) defined in docs/ci-cd/ci-cd-pipeline-empresarial.md §14.11.

## Requirements

### Requirement: cd-stage10-deployment-event-record

The cd-stage10-deployment-event-record step SHALL implement: Deployment event record: registra que paso en produccion (no repite el Evidence manifest de Stage 7). Se escribe SIEMPRE (job if: always()), tambien en fallo, aborto y rollback. Deployments API con required_contexts: [] y auto_merge: false. Estados in_progress -> success/failure/inactive. Campos: inicio/fin, commit SHA, SHA del deploy anterior, digest, actor, estrategia, ref al record de Stage 9, resumen del canary (AnalysisRun), ref del plan IaC (o N/A), ref de migracion EXPAND, resultado del smoke, resultado final, marca rollback/roll-forward/hotfix, ID de cambio (PR/issue). Procedencia: attestation solo si repo publico o Enterprise Cloud; si no, digest + SHA-256 del manifiesto. Retencion: GitHub conserva estados previos 90 dias (el actual permanece) -> copia duradera a Stage 9 (archive) / Stage 11 (export).

#### Scenario: Deploy exitoso

- WHEN Deploy exitoso
- THEN record con estado success y todos los campos.

#### Scenario: Deploy fallido

- WHEN Deploy fallido
- THEN record con estado failure (if: always()).

#### Scenario: Rollback ejecutado

- WHEN Rollback ejecutado
- THEN record con marca rollback y estado inactive del anterior.

#### Scenario: Repo privado Free

- WHEN Repo privado Free
- THEN procedencia via digest + SHA-256 del manifiesto (sin attestation).
