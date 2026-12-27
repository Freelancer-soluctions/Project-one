# Design - cd-stage10-deployment-event-record

## Decisiones

- D1: El record se escribe SIEMPRE (job if: always()), incluyendo fallo, aborto y rollback; es el audit trail de produccion.
- D2: Deployments API con required_contexts: [] (los gates ya corrieron; por defecto exige todos los contextos en success) y auto_merge: false (evita auto-merge en deploys por tag).
- D3: Estados: in_progress al inicio -> success / failure / inactive (deploys previos del mismo env pasan a inactive al tener exito).
- D4: Campos obligatorios: inicio/fin, commit SHA, SHA del deploy ANTERIOR, digest, actor, estrategia usada, ref al record de Stage 9, resumen del canary (AnalysisRun), ref del plan IaC (o N/A), ref de migracion EXPAND, resultado del smoke, resultado final, marca rollback/roll-forward/hotfix, ID de cambio (PR/issue).
- D5: Procedencia: attestation (gh attestation verify) solo si repo publico o Enterprise Cloud; si no, digest + SHA-256 del manifiesto.
- D6: Retencion: GitHub conserva estados previos 90 dias (el actual permanece); copia duradera a Stage 9 (archive) / Stage 11 (export).
- D7: Change record linkage: PR/issue de GitHub + ref al record de Stage 9 dentro del record; ticket externo solo si cliente/auditor lo exige.
- D8: Un solo job (no split): el record es una unidad atomica de audit trail.

## ADR/RFC

- ADR: cd-stage10-deployment-event-record implementa item del box GOVERNANCE Stage 10 (§14.11).

## Threat model

- Audit trail inmutable; procedencia condicional segun visibilidad del repo; sin bypass.

## Agregador

- Registrado en stage10-deploy-governance (dueño: cd-stage10-deploy-aggregator-topology). Membership declarada aqui; el registro (needs) solo lo escribe el owner. No se permite enganche directo a deploy-production.needs (topology D5).

## Archivos afectados

- .github/workflows/deploy.yml
- scripts/ci/
- docs/ci-cd/ci-cd-pipeline-empresarial.md
- docs/traceability/cd-stage10-deployment-event-record.md

## Review findings

- Creado tras investigacion del box GOVERNANCE (Stage 10) por @researcher.

## Veredicto

- **Bloqueante**.
