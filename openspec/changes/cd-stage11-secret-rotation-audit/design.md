# Design

## Context

See proposal.md — Why. ECS injects secrets at container start; rotation requires new task.

## Goals / Non-Goals

**Goals:** Secret inventory + rotation verification + no long-lived CI creds.

**Non-Goals:** Vault/ESO (K8s-specific).

## Decisions

- **ADR-001:** ECS Secrets Manager/SSM via task definition (not Vault/ESO).
- **ADR-002:** Audit verifies task start time > last rotation time.
- **ADR-003:** Rotation-date source: Secrets Manager rotation metadata (if auto-rotation enabled) else SSM parameter LastModified; manual entry in inventory as fallback.

## Risks / Trade-offs

- [Rotation without redeploy] → stale tasks use old secret.
- [Forced redeploy disruption] → alert + approval before force in production; force automatically only in staging.

## Migration Plan

1. Create secret inventory.
2. Implement audit job.
3. Verify in staging.

## Open Questions

- (none)

## Agregador

- BLOCKING verdict enforced via release-readiness checklist + manual gate (documented in tasks), not via aggregator membership.
- Excluded from `stage11-monitoring`/`stage11-complete` (per aggregator proposal: separate workflow / post-CD / governance).
- Security; no merge gate. Veredicto: ver proposal.md.

## Resultados de implementación (2026-12-21)

- ADR-001 confirmada: ECS Fargate + Secrets Manager/SSM con ARN injection; Vault/ESO descartados (K8s-specific).
- ADR-002: el audit exige `task.startedAt > secret.lastRotatedAt` (estricto; empate = obsoleta).
- ADR-003: metadata de Secrets Manager (`LastRotatedDate`) / SSM (`LastModifiedDate`) tienen prioridad; fallback a `lastRotatedAt` manual del inventario.
- Inventario SSOT: `config/secret-rotation.inventory.json` (clases `database`, `thirdPartyTokens`, `deployCredentials`, max age, última rotación y `expiryAlert`).
- Workflow separado `.github/workflows/secret-rotation-audit.yml` gateado por `SECRET_ROTATION_AUDIT_ENABLED == 'true'`, OIDC, evidencia `evidence-secret-rotation-audit-<run_id>` 90 días; excluido de `deploy.yml` y de los agregadores (gate por checklist/gate manual).
- Force-new-deployment: automático en staging; en production requiere `approve_force_production` y emite alerta si falta aprobación.
- No credenciales CI de larga duración: `auditCiCredentials` escanea `.github/workflows` y exige `role-to-assume` (OIDC) en `configure-aws-credentials`; confirma el proveedor OIDC en `infrastructure/modules/iam-oidc`.
- Validación local con `config/secret-rotation.sample-staging-input.json` (PASS); ejecución real en staging pendiente/unverified (sin credenciales ni cluster AWS en este entorno).
