# Proposal

## Why

Stage 7 necesita un cloud posture scan desplegado (Prowler) contra la cuenta AWS para detectar
configuraciones inseguras que IaC scanning no captura (porque se detectan después del apply). Prowler
es Apache-2.0, CLI: `prowler aws`. El box SECURITY revisado define: alcance = postura de la CUENTA AWS
(el CIS de Kubernetes queda con kube-bench en Stage 6), credenciales via rol ProwlerScan de SOLO LECTURA
asumido por OIDC con External ID, ejecución nocturna + cuando cambie IaC.

## What Changes

- Implementar job `security-cloud-posture-prowler` que ejecuta Prowler contra la cuenta AWS.
- Alcance: postura de la CUENTA AWS (no Kubernetes CIS, que es Stage 6 nocturno).
- Credenciales: rol ProwlerScan de SOLO LECTURA (SecurityAudit + job-function/ViewOnlyAccess +
  prowler-additions-policy.json), asumido por OIDC con External ID.
- Ejecución: nocturna (cron) + cuando cambie IaC; limitar con --services.
- Código de salida: por defecto 3 con checks fallidos → usar -z (o continue-on-error); informe (-M csv,html -o)
  como artifact → Stage 9.
- QUITADO: ScoutSuite (redundante con Prowler, última versión 5.14.0 de mayo 2024).
- QUITADO: CNAPP Runtime (Prisma/Wiz/Falco) — runtime → Stage 11; posture → Prowler.

## Capabilities

### New Capabilities

- `ci-stage7-cloud-posture-prowler`: Cloud posture scan deployed (Prowler) contra cuenta AWS con rol
  read-only, ejecución nocturna + IaC trigger.

### Modified Capabilities

- (none)

## Impact

- Affected workflows: `.github/workflows/` (nuevo workflow o job en scheduled-security.yml).
- New spec: `openspec/specs/ci-stage7-cloud-posture-prowler/spec.md`.
- Agregador: `stage7-security-complete` (advisory — skip autorizado cuando no cambia IaC).

## Non-goals

- No implementa DAST Active Scan (change separado `ci-stage7-dast-active-scan`).
- No implementa BOLA/BFLA dinámico (change separado `ci-stage7-api-security-testing`).
- No implementa CNAPP runtime posture (movido a Stage 11).
- No implementa ScoutSuite (redundante con Prowler).
- No implementa kube-bench (ya es Stage 6 nocturno).
- No bloquea el pipeline (advisory: baseline desconocido + rol AWS sin provisionar).

## Riesgos

- Rol IAM OIDC sin provisionar (Phase 2 skipped). Mitigación: bloqueado hasta que se provisione.
- Postura de cuenta con baseline desconocido (EKS gestionado = checks K8s pueden fallar por diseño).
  Mitigación: advisory, no bloqueante, hasta baseline limpio.
- prowler-additions-policy.json no leído. Mitigación: leer el JSON antes de adoptar.

## Dependencias

- `ci-stage7-dast-active-scan`: El agregador `stage7-security-complete` debe existir (hosted by DAST change).
- AWS IAM: rol ProwlerScan debe estar provisionado (bloqueado hasta entonces).
