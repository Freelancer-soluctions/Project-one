# Proposal: ci-ruleset-config-drift-guard

## Why

El ruleset de tags (`target: tag`, patrón `v*.*.*`) es la única defensa contra mutación de tags en GHCR (que no tiene inmutabilidad nativa). Pero **nadie vigila el ruleset mismo**: un admin podría desactivar `enforcement`, ampliar el bypass, o eliminar el ruleset sin detección. En plan Free no hay audit log streaming (Enterprise only), por lo que el guard de config-drift compensa esa brecha.

El repo ya tiene `tag-immutability-drift.yml` (cron diario) que detecta drift de **digests** en GHCR, pero no detecta drift de **configuración del ruleset**.

## What Changes

- Añadir un job o step en un workflow programado (puede extender `tag-immutability-drift.yml` o crear `ruleset-drift.yml`) que:
  - GET `repos/{owner}/{repo}/rulesets?targets=tag`
  - Verifique que existe al menos un ruleset con `target: tag`, `enforcement: active`, patrón `v*.*.*`
  - Verifique que `bypass_actors` contiene exactamente un actor `Integration` con `actor_id == APP_ID`
  - Verifique que no hay `RepositoryRole` ni `OrganizationAdmin` en bypass
  - Si alguna verificación falla, emitir `::warning::` o crear un issue
- Crear `scripts/ci/tag-ruleset-verify.mjs` que aserte que el ruleset live ≡ `buildTagRuleset()` output (el generador como fuente de verdad).

## Capabilities

### New Capabilities

- `ruleset-config-drift-guard`: Vigilancia de la configuración del ruleset de tags contra drift silencioso.

### Modified Capabilities

- `ci-stage5-tag-immutability`: Añadir guard de config-drift como capa de defensa.

## Impact

- Affected code: `scripts/ci/tag-ruleset-verify.mjs` (nuevo), `.github/workflows/tag-immutability-drift.yml` (extender) o nuevo workflow.
- No API, schema ni código de aplicación. Cambio de CI/CD puramente.
- Dependencias: `ci-stage5-tag-immutability` (task 1.1 aplicada) — el guard aserta sobre el ruleset que ese change crea.

## Non-goals

- No se migra a policy-as-code (Terraform) — documentado como alternativa futura.
- No se añade audit log streaming (Enterprise only).
- No se cambia el escaneo ni el SBOM.
