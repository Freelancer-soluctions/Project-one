# Stage 6 — Drift de infraestructura (Terraform)

> Change: `openspec/changes/cd-stage6-drift-detection/`.
> Workflow: `.github/workflows/infrastructure-drift.yml`.
> Script: `scripts/ci/infrastructure-drift-detection.mjs`.

## Cuándo corre

Solo **nocturno** (`cron 0 4 * * *` sobre `main`) y por `workflow_dispatch`. No
corre por deploy: el drift se mide contra el state remoto con
`terraform plan -refresh-only -detailed-exitcode`, una operación de solo
lectura. El doc autoritativo (`ci-cd-pipeline-empresarial.md`, Stage 6 SECURITY)
también lo define como job nocturno separado.

## Contrato de exit codes

| Exit | Significado     | Resultado                                       |
| ---- | --------------- | ----------------------------------------------- |
| 0    | sin drift       | verde                                           |
| 1    | error de plan   | rojo (siempre)                                  |
| 2    | drift detectado | rojo por defecto; `DRIFT_MODE=alert` solo avisa |
| otro | inesperado      | rojo                                            |

## Reporte

Se leen `resource_drift[]` y `resource_changes[]` del plan JSON (un plan
`-refresh-only` llena solo la primera) y se clasifican en
`added`/`modified`/`deleted` (`change.actions` create/update/delete; `no-op` se
ignora; un address repetido cuenta una vez). El reporte JSON incluye `total`,
`changes`, `driftMode` y `override`. Se sube como artifact
(`infrastructure-drift-<run_id>`, 90 días) junto al plan.

## Override

`workflow_dispatch` con `override_drift=true`. Solo quien puede lanzar el
dispatch: GitHub exige permiso de escritura en el repo (no hay una comprobación
extra de "maintainer"). Deja una entrada auditada en el step summary (actor,
commit, run). El gate pasa con `status: override`; no se aplica nada.

## Credenciales

OIDC con `vars.DRIFT_ROLE_ARN` (fallback `AWS_ROLE_ARN`). El rol debe ser
**read-only** (`Describe*`, `Get*`, `List*`, `s3:GetObject` del state y lock).

## Triage de state obsoleto

1. Confirmar si el cambio fue manual en consola: `terraform state list` y
   comparar con el recurso real.
2. Si es legítimo: importar (`terraform import`) o codificar el recurso en
   `infrastructure/` y abrir PR; no usar el override como costumbre.
3. Si es ruido por lectura eventual: revisar el reporte y re-ejecutar el plan
   antes de abrir incidente.
4. El override deja auditoría; un drift repetido debe convertirse en excepción
   documentada (baseline), nunca en silencio.

## Keepalive (repo público)

GitHub desactiva workflows programados tras 60 días sin actividad. Si el repo
pasa a público, añadir un keepalive (commit trivial programado) o mover el
repo a privado.

## Prerrequisitos

- `vars.AWS_ROLE_ARN` (o `DRIFT_ROLE_ARN`) configurado; sin él el job se salta.
- State remoto inicializado (C5 `infrastructure/envs/staging`, backend S3).
- Terraform 1.9.8 en `mise.toml` (aplicado por `mise-action`).
